<?php
/**
 * Plugin Name: Aliandabi Product Details
 * Description: Stone, dimension and sizing fields for products and variations, shown on the Next.js storefront.
 * Version:     2.5.1
 *
 * Install: replace the earlier stone-fields snippet with this whole file (Code Snippets plugin, or save it as
 *          wp-content/mu-plugins/aa-product-details.php). Do not run both at the same time.
 *
 * Where to fill it in:
 *  - Product data > "Product Details" tab: values for the whole product (simple products, and the
 *    default for every variation of a variable product).
 *  - Product data > Variations > each variation: the same fields. A filled variation field wins;
 *    an empty one falls back to the product value.
 * Empty fields are deleted, never sent to the storefront, and never shown.
 * CSV (Products > Export / Import): every field below, plus Variant Title, has its own column
 *   (e.g. "Diamond Color") for products and variations, and is matched automatically on import.
 *   An empty cell on import clears that field; leaving the column out of the CSV changes nothing.
 * Videos (2.3.0; direct video files since 2.4.0): paste one or more Vimeo links or direct video file links
 *   (.mp4, .webm, .mov, e.g. from Amazon S3), one per line, in the "Videos" box
 *   (Product Details tab for the product, and optionally on a variation). They appear in the storefront's
 *   image gallery as a thumbnail with a play button, right after the first photo. A variation with its own
 *   links shows those; a variation with none shows the product's. CSV column: "Vimeo Videos" (Vimeo or file links
 *   separated by spaces or new lines).
 * Total Ct Wt is not a field: the storefront adds Main Stone Wt + Side Stone Wt.
 *
 * Variant Title / Variant Description (variations only):
 *  - "Variant Title" is a new field on each variation. When filled, the product page shows it in place
 *    of the product title while that variation is chosen.
 *  - "Variant Description" is WooCommerce's own "Description" box on each variation (already there,
 *    no new field). When filled, it replaces the product description while that variation is chosen.
 *  Empty = the page keeps the product's own title / description.
 *
 * Storefront: the values are added to the public WooCommerce Store API (no keys needed) as
 *   /wp-json/wc/store/v1/products/{id} -> extensions.aliandabi = {
 *       "details": { "ring_size": "7", ... }, "variant_title": "", "variant_description": "",
 *       "videos": [ "https://vimeo.com/123456789", ... ] }
 * Keys are the meta keys without the "_aa_" prefix. For a variation the values are already merged
 * with the parent's.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** Variation-only: replaces the product title on the storefront when set. */
const AA_VARIANT_TITLE = '_aa_variant_title';

/** Product and variation: Vimeo links for the gallery, one per line. */
const AA_VIMEO_VIDEOS = '_aa_vimeo_videos';

/** File types that play directly in the browser's own video player. */
const AA_VIDEO_FILE_EXT = 'mp4|m4v|webm|mov|ogv';

/**
 * Keeps only video links from what was typed or imported and returns them one per line:
 *  - Vimeo links (with or without https://) and Vimeo's "Embed" code (<iframe src="https://player.vimeo.com/video/...">)
 *  - direct video files (https://.../video.mp4, .m4v, .webm, .mov, .ogv), e.g. from Amazon S3
 * Links may be one per line or separated by spaces/commas. Everything else is dropped.
 */
function aa_vimeo_clean( $raw ) {
	$text  = html_entity_decode( wp_unslash( (string) $raw ), ENT_QUOTES );
	$links = array();
	// Direct video files first (full https links only).
	preg_match_all( '#https?://[^\s"\'<>,]+?\.(?:' . AA_VIDEO_FILE_EXT . ')(?:\?[^\s"\'<>,]*)?(?=[\s"\'<>,]|$)#i', $text, $files );
	foreach ( $files[0] as $part ) {
		$url = esc_url_raw( $part, array( 'http', 'https' ) );
		if ( $url && ! in_array( $url, $links, true ) ) {
			$links[] = $url;
		}
	}
	// Vimeo pages, player links and embed code.
	preg_match_all( '#(?:https?:)?(?://)?(?:[a-z0-9-]+\.)?vimeo\.com/[^\s"\'<>,]+#i', $text, $found );
	foreach ( $found[0] as $part ) {
		$part = preg_replace( '#^(?:https?:)?//#i', '', $part );
		$url  = esc_url_raw( 'https://' . $part, array( 'https' ) );
		if ( $url && preg_match( '#/\d{5,}#', $url ) && ! in_array( $url, $links, true ) ) {
			$links[] = $url;
		}
	}
	return implode( "\n", $links );
}

/** The saved links of one product or variation as a list. */
function aa_vimeo_list( $product ) {
	if ( ! $product instanceof WC_Product ) {
		return array();
	}
	$value = trim( (string) $product->get_meta( AA_VIMEO_VIDEOS, true ) );
	return '' === $value ? array() : array_values( array_filter( array_map( 'trim', explode( "\n", $value ) ) ) );
}

/** Links for the storefront: a variation's own, or its parent product's when it has none. */
function aa_vimeo_values( $product ) {
	$links = aa_vimeo_list( $product );
	if ( ! $links && $product instanceof WC_Product && $product->is_type( 'variation' ) ) {
		$links = aa_vimeo_list( wc_get_product( $product->get_parent_id() ) );
	}
	return $links;
}

/** meta key => [ label, input type, step, placeholder ] */
function aa_stone_fields() {
	return array(
		'_aa_diamond_color'    => array( 'Diamond Color', 'text', '', 'e.g. F' ),
		'_aa_diamond_clarity'  => array( 'Diamond Clarity', 'text', '', 'e.g. VS1' ),
		'_aa_main_stone_wt'    => array( 'Main Stone Wt (ct)', 'number', '0.01', 'e.g. 1.00' ),
		'_aa_main_stone_qty'   => array( 'Main Stone Qty', 'number', '1', 'e.g. 1' ),
		'_aa_side_stone_wt'    => array( 'Side Stone Wt (ct)', 'number', '0.01', 'e.g. 0.50' ),
		'_aa_side_stone_qty'   => array( 'Side Stone Qty', 'number', '1', 'e.g. 24' ),
		'_aa_number_of_stones' => array( 'Total Number of Stones', 'number', '1', 'e.g. 25' ),
		'_aa_length_mm'        => array( 'Length (mm)', 'number', '0.01', 'e.g. 20' ),
		'_aa_width_mm'         => array( 'Width (mm)', 'number', '0.01', 'e.g. 6.5' ),
		'_aa_height_mm'        => array( 'Height (mm)', 'number', '0.01', 'e.g. 7' ),
		'_aa_ring_size'        => array( 'Ring Size', 'text', '', 'e.g. 7' ),
		'_aa_bracelet_length'  => array( 'Bracelet Length', 'text', '', 'e.g. 7 in' ),
		'_aa_necklace_length'  => array( 'Necklace Length', 'text', '', 'e.g. 18 in' ),
		'_aa_clasp_type'       => array( 'Clasp Type', 'text', '', 'e.g. Lobster' ),
	);
}

/** Cleans one submitted value. */
function aa_stone_clean( $raw ) {
	return trim( sanitize_text_field( wp_unslash( (string) $raw ) ) );
}

/* ---------- Product level: "Product Details" tab ---------- */

add_filter( 'woocommerce_product_data_tabs', function ( $tabs ) {
	$tabs['aa_stone'] = array(
		'label'    => __( 'Product Details' ),
		'target'   => 'aa_stone_data',
		'class'    => array(),
		'priority' => 65,
	);
	return $tabs;
} );

add_action( 'woocommerce_product_data_panels', function () {
	global $post;
	echo '<div id="aa_stone_data" class="panel woocommerce_options_panel hidden"><div class="options_group">';
	echo '<p class="form-field"><em>Empty fields are hidden on the website. On a variable product these are the defaults; a value set on a variation wins.</em></p>';
	foreach ( aa_stone_fields() as $key => $f ) {
		list( $label, $type, $step, $placeholder ) = $f;
		$attrs = array();
		if ( 'number' === $type ) {
			$attrs = array( 'step' => $step, 'min' => '0' );
		}
		woocommerce_wp_text_input( array(
			'id'                => $key,
			'label'             => $label,
			'type'              => $type,
			'placeholder'       => $placeholder,
			'value'             => get_post_meta( $post->ID, $key, true ),
			'custom_attributes' => $attrs,
		) );
	}
	echo '</div><div class="options_group">';
	woocommerce_wp_textarea_input( array(
		'id'          => AA_VIMEO_VIDEOS,
		'label'       => 'Videos',
		'placeholder' => "https://vimeo.com/123456789\nhttps://example.com/video.mp4",
		'description' => 'One link per line: a Vimeo link or a direct video file (.mp4, .webm, .mov). Shown in the website image gallery right after the first photo.',
		'desc_tip'    => false,
		'rows'        => 3,
		'value'       => get_post_meta( $post->ID, AA_VIMEO_VIDEOS, true ),
	) );
	echo '</div></div>';
} );

add_action( 'woocommerce_admin_process_product_object', function ( $product ) {
	foreach ( array_keys( aa_stone_fields() ) as $key ) {
		$value = isset( $_POST[ $key ] ) ? aa_stone_clean( $_POST[ $key ] ) : '';
		if ( '' === $value ) {
			$product->delete_meta_data( $key );
		} else {
			$product->update_meta_data( $key, $value );
		}
	}
	$videos = isset( $_POST[ AA_VIMEO_VIDEOS ] ) ? aa_vimeo_clean( $_POST[ AA_VIMEO_VIDEOS ] ) : '';
	if ( '' === $videos ) {
		$product->delete_meta_data( AA_VIMEO_VIDEOS );
	} else {
		$product->update_meta_data( AA_VIMEO_VIDEOS, $videos );
	}
} );

/* ---------- Variation level ---------- */

add_action( 'woocommerce_product_after_variable_attributes', function ( $loop, $variation_data, $variation ) {
	echo '<div class="aa-variation-details" style="clear:both;padding-top:8px;">';
	woocommerce_wp_text_input( array(
		'id'            => "aa_var_aa_variant_title_{$loop}",
		'name'          => "aa_var_aa_variant_title[{$loop}]",
		'label'         => 'Variant Title',
		'placeholder'   => 'Leave empty to use the product title',
		'description'   => 'Shown instead of the product title when this variation is chosen. For a Variant Description use the Description box above.',
		'value'         => get_post_meta( $variation->ID, AA_VARIANT_TITLE, true ),
		'wrapper_class' => 'form-row form-row-full',
	) );
	echo '<p class="form-row form-row-full" style="margin-bottom:0;"><strong>Product Details</strong> <em>(leave empty to use the product value)</em></p>';
	$i = 0;
	foreach ( aa_stone_fields() as $key => $f ) {
		list( $label, $type, $step, $placeholder ) = $f;
		$attrs = array();
		if ( 'number' === $type ) {
			$attrs = array( 'step' => $step, 'min' => '0' );
		}
		woocommerce_wp_text_input( array(
			'id'                => "aa_var{$key}_{$loop}",
			'name'              => "aa_var{$key}[{$loop}]",
			'label'             => $label,
			'type'              => $type,
			'placeholder'       => $placeholder,
			'value'             => get_post_meta( $variation->ID, $key, true ),
			'custom_attributes' => $attrs,
			'wrapper_class'     => 'form-row ' . ( 0 === $i % 2 ? 'form-row-first' : 'form-row-last' ),
		) );
		$i++;
	}
	woocommerce_wp_textarea_input( array(
		'id'            => "aa_var_aa_vimeo_videos_{$loop}",
		'name'          => "aa_var_aa_vimeo_videos[{$loop}]",
		'label'         => 'Videos',
		'placeholder'   => 'Leave empty to use the product videos',
		'description'   => 'One link per line: Vimeo or a direct .mp4 / .webm / .mov file. Shown while this variation is chosen.',
		'rows'          => 2,
		'value'         => get_post_meta( $variation->ID, AA_VIMEO_VIDEOS, true ),
		'wrapper_class' => 'form-row form-row-full',
	) );
	echo '</div>';
}, 10, 3 );

add_action( 'woocommerce_save_product_variation', function ( $variation_id, $loop ) {
	$variation = wc_get_product( $variation_id );
	if ( ! $variation ) {
		return;
	}
	foreach ( array_merge( array( AA_VARIANT_TITLE ), array_keys( aa_stone_fields() ) ) as $key ) {
		$field = "aa_var{$key}";
		$value = isset( $_POST[ $field ][ $loop ] ) ? aa_stone_clean( $_POST[ $field ][ $loop ] ) : '';
		if ( '' === $value ) {
			$variation->delete_meta_data( $key );
		} else {
			$variation->update_meta_data( $key, $value );
		}
	}
	$field  = 'aa_var_aa_vimeo_videos';
	$videos = isset( $_POST[ $field ][ $loop ] ) ? aa_vimeo_clean( $_POST[ $field ][ $loop ] ) : '';
	if ( '' === $videos ) {
		$variation->delete_meta_data( AA_VIMEO_VIDEOS );
	} else {
		$variation->update_meta_data( AA_VIMEO_VIDEOS, $videos );
	}
	$variation->save();
}, 10, 2 );

/* ---------- Values for a product or variation (variation wins, parent fills the gaps) ---------- */

/** Returns [ 'ring_size' => '7', ... ] with only non-empty values. */
function aa_stone_values( $product ) {
	$out = array();
	if ( ! $product instanceof WC_Product ) {
		return $out;
	}
	$parent = $product->is_type( 'variation' ) ? wc_get_product( $product->get_parent_id() ) : null;
	foreach ( array_keys( aa_stone_fields() ) as $key ) {
		$value = trim( (string) $product->get_meta( $key, true ) );
		if ( '' === $value && $parent ) {
			$value = trim( (string) $parent->get_meta( $key, true ) );
		}
		if ( '' !== $value ) {
			$out[ substr( $key, 4 ) ] = $value; // drop the "_aa_" prefix
		}
	}
	return $out;
}

/* ---------- Price of an out-of-stock variable product ---------- */

/**
 * With "Hide out of stock items" on, WooCommerce leaves out-of-stock variations out of a variable
 * product's price, so a product whose variations are all out of stock reports a price of 0.
 * This works out the price from every published variation instead, in the Store API's money format
 * (minor units as strings, e.g. "245000" for $2,450.00). Null when the normal price is fine.
 */
function aa_price_fallback( $product ) {
	if ( ! $product instanceof WC_Product || ! $product->is_type( 'variable' ) || (float) $product->get_price() > 0 ) {
		return null;
	}
	// Every variation, including disabled ones and ones WooCommerce hides because they are out of stock.
	$ids = get_posts( array(
		'post_type'      => 'product_variation',
		'post_parent'    => $product->get_id(),
		'post_status'    => array( 'publish', 'private' ),
		'posts_per_page' => -1,
		'fields'         => 'ids',
	) );
	$scale = pow( 10, wc_get_price_decimals() );
	$best  = null;
	$max   = null;
	foreach ( $ids as $id ) {
		$regular = (float) get_post_meta( $id, '_regular_price', true );
		$price   = (float) get_post_meta( $id, '_price', true );
		if ( $price <= 0 ) {
			$sale  = (float) get_post_meta( $id, '_sale_price', true );
			$price = $sale > 0 ? $sale : $regular;
		}
		if ( $price <= 0 ) {
			continue;
		}
		if ( null === $best || $price < $best['price'] ) {
			$best = array( 'price' => $price, 'regular' => max( $price, $regular ) );
		}
		$max = null === $max ? $price : max( $max, $price );
	}
	if ( null === $best ) {
		// Last resort: the parent's own stored price, if WooCommerce kept one.
		$parent = (float) get_post_meta( $product->get_id(), '_price', true );
		if ( $parent <= 0 ) {
			return null;
		}
		$best = array( 'price' => $parent, 'regular' => $parent );
		$max  = $parent;
	}
	$minor = function ( $amount ) use ( $scale ) {
		return (string) (int) round( $amount * $scale );
	};
	return array(
		'price'         => $minor( $best['price'] ),
		'regular_price' => $minor( $best['regular'] ),
		'min_amount'    => $minor( $best['price'] ),
		'max_amount'    => $minor( $max ),
	);
}

/* ---------- Public Store API (what the storefront reads) ---------- */

add_action( 'woocommerce_blocks_loaded', function () {
	if ( ! function_exists( 'woocommerce_store_api_register_endpoint_data' ) ) {
		return;
	}
	woocommerce_store_api_register_endpoint_data( array(
		'endpoint'        => \Automattic\WooCommerce\StoreApi\Schemas\V1\ProductSchema::IDENTIFIER,
		'namespace'       => 'aliandabi',
		'data_callback'   => function ( $product ) {
			$is_variation = $product instanceof WC_Product && $product->is_type( 'variation' );
			$description  = $is_variation ? trim( (string) $product->get_description() ) : '';
			return array(
				'details'             => (object) aa_stone_values( $product ),
				'variant_title'       => $is_variation ? trim( (string) $product->get_meta( AA_VARIANT_TITLE, true ) ) : '',
				'variant_description' => '' === $description ? '' : wp_kses_post( wpautop( $description ) ),
				'videos'              => aa_vimeo_values( $product ),
				'price_fallback'      => aa_price_fallback( $product ),
			);
		},
		'schema_callback' => function () {
			return array(
				'details' => array(
					'description' => 'Stone, dimension and sizing details (empty fields left out).',
					'type'        => 'object',
					'context'     => array( 'view', 'edit' ),
					'readonly'    => true,
				),
				'variant_title'       => array(
					'description' => 'Variation title override (empty = use the product title).',
					'type'        => 'string',
					'context'     => array( 'view', 'edit' ),
					'readonly'    => true,
				),
				'variant_description' => array(
					'description' => 'Variation description as HTML (empty = use the product description).',
					'type'        => 'string',
					'context'     => array( 'view', 'edit' ),
					'readonly'    => true,
				),
				'videos'              => array(
					'description' => 'Video links for the gallery, Vimeo or direct files (a variation without its own gets the product links).',
					'type'        => 'array',
					'items'       => array( 'type' => 'string' ),
					'context'     => array( 'view', 'edit' ),
					'readonly'    => true,
				),
				'price_fallback'      => array(
					'description' => 'Price from all variations when every variation is out of stock (null otherwise).',
					'type'        => array( 'object', 'null' ),
					'context'     => array( 'view', 'edit' ),
					'readonly'    => true,
				),
			);
		},
		'schema_type'     => ARRAY_A,
	) );
} );

/* ---------- WP REST API field (kept from the first version; needs auth for wc/v3) ---------- */

add_action( 'rest_api_init', function () {
	foreach ( array( 'product', 'product_variation' ) as $type ) {
		register_rest_field( $type, 'stone_details', array(
			'get_callback' => function ( $obj ) {
				$id = is_array( $obj ) ? ( $obj['id'] ?? 0 ) : 0;
				return (object) aa_stone_values( wc_get_product( $id ) );
			},
			'schema'       => array( 'type' => 'object', 'context' => array( 'view', 'edit' ) ),
		) );
	}
} );

/* ---------- CSV export / import (Products > Export, Products > Import) ---------- */

/** CSV column id => [ meta key, column heading ]. */
function aa_stone_csv_columns() {
	$cols = array(
		'aa_variant_title' => array( AA_VARIANT_TITLE, 'Variant Title' ),
		'aa_vimeo_videos'  => array( AA_VIMEO_VIDEOS, 'Vimeo Videos' ),
	);
	foreach ( aa_stone_fields() as $key => $f ) {
		$cols[ ltrim( $key, '_' ) ] = array( $key, $f[0] );
	}
	return $cols;
}

// Export: add one readable column per field (filled for products and variations alike).
function aa_stone_csv_export_columns( $columns ) {
	foreach ( aa_stone_csv_columns() as $id => $c ) {
		$columns[ $id ] = $c[1];
	}
	return $columns;
}
add_filter( 'woocommerce_product_export_column_names', 'aa_stone_csv_export_columns' );
add_filter( 'woocommerce_product_export_product_default_columns', 'aa_stone_csv_export_columns' );

foreach ( array_keys( aa_stone_csv_columns() ) as $aa_csv_id ) {
	add_filter( "woocommerce_product_export_product_column_{$aa_csv_id}", function ( $value, $product, $column_id ) {
		$cols = aa_stone_csv_columns();
		return isset( $cols[ $column_id ] ) ? (string) $product->get_meta( $cols[ $column_id ][0], true ) : $value;
	}, 10, 3 );
}

// Import: offer the fields in the column-mapping dropdown...
add_filter( 'woocommerce_csv_product_import_mapping_options', function ( $options ) {
	foreach ( aa_stone_csv_columns() as $id => $c ) {
		$options[ $id ] = $c[1];
	}
	return $options;
} );

// ...and match the column headings automatically (exact heading, or the column id).
add_filter( 'woocommerce_csv_product_import_mapping_default_columns', function ( $columns ) {
	foreach ( aa_stone_csv_columns() as $id => $c ) {
		$columns[ $c[1] ]             = $id;
		$columns[ strtolower( $c[1] ) ] = $id;
		$columns[ $id ]               = $id;
	}
	return $columns;
} );

// Save the imported values. A column that is in the CSV but empty clears the field.
add_filter( 'woocommerce_product_import_pre_insert_product_object', function ( $product, $data ) {
	foreach ( aa_stone_csv_columns() as $id => $c ) {
		if ( ! array_key_exists( $id, $data ) ) {
			continue; // column not in this CSV: leave the field alone
		}
		$value = AA_VIMEO_VIDEOS === $c[0] ? aa_vimeo_clean( $data[ $id ] ) : trim( sanitize_text_field( (string) $data[ $id ] ) );
		if ( '' === $value ) {
			$product->delete_meta_data( $c[0] );
		} else {
			$product->update_meta_data( $c[0], $value );
		}
	}
	return $product;
}, 10, 2 );
