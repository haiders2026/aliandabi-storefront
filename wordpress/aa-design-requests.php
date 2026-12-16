<?php
/**
 * Plugin Name: Headless Design Requests
 * Description: Saves Custom Design requests sent from the Next.js storefront under "Design Requests" in WP admin.
 * Version:     1.0.0
 *
 * Install: drop this file into wp-content/mu-plugins/ (next to headless-checkout-bridge.php).
 * Secret:  add this line to wp-config.php, above "That's all, stop editing!", with the same value as the
 *          WP_FORM_SECRET environment variable in Vercel:
 *              define( 'AA_HEADLESS_SECRET', 'a-long-random-string' );
 * Endpoint: POST /wp-json/aa/v1/custom-design (multipart form, header X-AA-Secret).
 * Emails:  each request emails the shop (AA_DR_NOTIFY_EMAIL if defined, else the WordPress admin email)
 *          with the photo attached, and sends the customer a confirmation, through wp_mail().
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

const AA_DR_TYPE = 'aa_design_request';

/** Fields stored on each request: meta key => admin label. */
function aa_dr_fields() {
	return array(
		'email'  => 'Email',
		'phone'  => 'Phone',
		'type'   => 'Piece type',
		'metal'  => 'Metal',
		'budget' => 'Budget',
	);
}

add_action(
	'init',
	function () {
		register_post_type(
			AA_DR_TYPE,
			array(
				'labels'          => array(
					'name'          => 'Design Requests',
					'singular_name' => 'Design Request',
					'edit_item'     => 'Design Request',
					'search_items'  => 'Search requests',
					'not_found'     => 'No design requests yet',
				),
				'public'          => false,
				'show_ui'         => true,
				'show_in_menu'    => true,
				'menu_position'   => 26,
				'menu_icon'       => 'dashicons-art',
				'supports'        => array( 'title', 'editor' ),
				'capability_type' => 'post',
				'capabilities'    => array( 'create_posts' => 'do_not_allow' ), // only the storefront creates them
				'map_meta_cap'    => true,
			)
		);
	}
);

/* ---------- REST endpoint the storefront posts to ---------- */

add_action(
	'rest_api_init',
	function () {
		register_rest_route(
			'aa/v1',
			'/custom-design',
			array(
				'methods'             => 'POST',
				'callback'            => 'aa_dr_create',
				'permission_callback' => function ( WP_REST_Request $req ) {
					$sent = (string) $req->get_header( 'x_aa_secret' );
					return defined( 'AA_HEADLESS_SECRET' ) && AA_HEADLESS_SECRET && hash_equals( AA_HEADLESS_SECRET, $sent );
				},
			)
		);
	}
);

function aa_dr_create( WP_REST_Request $req ) {
	$get = function ( $key, $max ) use ( $req ) {
		return mb_substr( sanitize_text_field( (string) $req->get_param( $key ) ), 0, $max );
	};
	$name    = $get( 'name', 120 );
	$email   = sanitize_email( (string) $req->get_param( 'email' ) );
	$phone   = $get( 'phone', 60 );
	$details = mb_substr( sanitize_textarea_field( (string) $req->get_param( 'details' ) ), 0, 5000 );
	if ( '' === $name || ! is_email( $email ) || '' === $phone || '' === $details ) {
		return new WP_Error( 'aa_dr_invalid', 'Missing name, email, phone or details.', array( 'status' => 400 ) );
	}
	$type = $get( 'type', 60 );

	$post_id = wp_insert_post(
		array(
			'post_type'    => AA_DR_TYPE,
			'post_status'  => 'private',
			'post_title'   => $name . ( $type ? ' – ' . $type : '' ),
			'post_content' => $details,
		),
		true
	);
	if ( is_wp_error( $post_id ) ) {
		return $post_id;
	}
	update_post_meta( $post_id, 'aa_dr_email', $email );
	foreach ( array( 'phone' => 60, 'type' => 60, 'metal' => 60, 'budget' => 60 ) as $key => $max ) {
		update_post_meta( $post_id, 'aa_dr_' . $key, $get( $key, $max ) );
	}

	// Optional inspiration photo -> Media Library, attached to the request.
	$files = $req->get_file_params();
	if ( ! empty( $files['image']['tmp_name'] ) && UPLOAD_ERR_OK === (int) $files['image']['error'] ) {
		$check = wp_check_filetype_and_ext( $files['image']['tmp_name'], $files['image']['name'] );
		$ok    = in_array( $check['type'], array( 'image/jpeg', 'image/png', 'image/webp' ), true );
		if ( $ok && $files['image']['size'] <= 8 * MB_IN_BYTES ) {
			require_once ABSPATH . 'wp-admin/includes/file.php';
			require_once ABSPATH . 'wp-admin/includes/media.php';
			require_once ABSPATH . 'wp-admin/includes/image.php';
			$att_id = media_handle_sideload(
				array(
					'name'     => sanitize_file_name( $files['image']['name'] ),
					'tmp_name' => $files['image']['tmp_name'],
				),
				$post_id,
				'Design request photo: ' . $name
			);
			if ( ! is_wp_error( $att_id ) ) {
				update_post_meta( $post_id, 'aa_dr_image', $att_id );
			}
		}
	}

	$edit_url = admin_url( 'post.php?post=' . $post_id . '&action=edit' );
	$mailed   = aa_dr_send_emails( $post_id, $name, $email, $details, $edit_url );

	return rest_ensure_response(
		array(
			'ok'       => true,
			'id'       => $post_id,
			'edit_url' => $edit_url,
			'mailed'   => $mailed,
		)
	);
}

/** Emails the shop (with the photo) and the customer. Returns whether the shop email went out. */
function aa_dr_send_emails( $post_id, $name, $email, $details, $edit_url ) {
	$shop_name = wp_specialchars_decode( get_bloginfo( 'name' ), ENT_QUOTES );
	$notify    = defined( 'AA_DR_NOTIFY_EMAIL' ) && AA_DR_NOTIFY_EMAIL ? AA_DR_NOTIFY_EMAIL : get_option( 'admin_email' );

	$lines = array();
	$lines[] = 'Name: ' . $name;
	foreach ( aa_dr_fields() as $key => $label ) {
		$val     = get_post_meta( $post_id, 'aa_dr_' . $key, true );
		$lines[] = $label . ': ' . ( '' !== $val ? $val : '-' );
	}
	$summary = implode( "\n", $lines ) . "\n\n" . $details;

	$files = array();
	$att   = (int) get_post_meta( $post_id, 'aa_dr_image', true );
	if ( $att && get_attached_file( $att ) ) {
		$files[] = get_attached_file( $att );
	}

	$type    = get_post_meta( $post_id, 'aa_dr_type', true );
	$to_shop = wp_mail(
		$notify,
		sprintf( 'New custom design request: %s from %s', $type ? $type : 'piece', $name ),
		$summary . "\n\nView in WP admin: " . $edit_url,
		array( 'Reply-To: ' . $name . ' <' . $email . '>' ),
		$files
	);

	wp_mail(
		$email,
		sprintf( 'We received your custom design request – %s', $shop_name ),
		"Hi {$name},\n\nThank you for your custom design request. We will get back to you soon for more details.\n\n" .
		"Here is what you sent us:\n\n" . $summary . "\n\n" . $shop_name,
		array( 'Reply-To: ' . $notify )
	);

	return (bool) $to_shop;
}

/* ---------- Admin screens ---------- */

add_filter(
	'manage_' . AA_DR_TYPE . '_posts_columns',
	function ( $cols ) {
		return array(
			'cb'        => $cols['cb'],
			'title'     => 'Request',
			'aa_email'  => 'Email',
			'aa_budget' => 'Budget',
			'aa_photo'  => 'Photo',
			'date'      => 'Received',
		);
	}
);

add_action(
	'manage_' . AA_DR_TYPE . '_posts_custom_column',
	function ( $col, $post_id ) {
		if ( 'aa_email' === $col ) {
			$email = get_post_meta( $post_id, 'aa_dr_email', true );
			printf( '<a href="mailto:%1$s">%1$s</a>', esc_attr( $email ) );
		} elseif ( 'aa_budget' === $col ) {
			echo esc_html( get_post_meta( $post_id, 'aa_dr_budget', true ) ?: '–' );
		} elseif ( 'aa_photo' === $col ) {
			$att = (int) get_post_meta( $post_id, 'aa_dr_image', true );
			echo $att ? wp_get_attachment_image( $att, array( 48, 48 ) ) : '–';
		}
	},
	10,
	2
);

add_action(
	'add_meta_boxes_' . AA_DR_TYPE,
	function () {
		add_meta_box(
			'aa_dr_details',
			'Customer details',
			function ( $post ) {
				echo '<table class="form-table" role="presentation">';
				foreach ( aa_dr_fields() as $key => $label ) {
					$val = get_post_meta( $post->ID, 'aa_dr_' . $key, true );
					if ( 'email' === $key && $val ) {
						$val = sprintf( '<a href="mailto:%1$s">%1$s</a>', esc_attr( $val ) );
					} else {
						$val = esc_html( $val ?: '–' );
					}
					printf( '<tr><th scope="row">%s</th><td>%s</td></tr>', esc_html( $label ), $val ); // phpcs:ignore WordPress.Security.EscapeOutput
				}
				$att = (int) get_post_meta( $post->ID, 'aa_dr_image', true );
				if ( $att ) {
					printf(
						'<tr><th scope="row">Photo</th><td><a href="%s" target="_blank" rel="noopener">%s</a></td></tr>',
						esc_url( wp_get_attachment_url( $att ) ),
						wp_get_attachment_image( $att, 'medium' )
					);
				}
				echo '</table><p class="description">The text box below holds the customer\'s description.</p>';
			},
			AA_DR_TYPE,
			'normal',
			'high'
		);
	}
);
