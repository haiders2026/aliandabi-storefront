<?php
/**
 * Plugin Name: Aliandabi Weekly Spotlight
 * Description: Tells the Next.js storefront which product to show in the home page "Weekly Spotlight", and when its sale ends.
 * Version:     1.0.0
 *
 * Install: Code Snippets > Add New, paste this whole file (Run everywhere), save and activate.
 *          (Or save it as wp-content/mu-plugins/aa-weekly-spotlight.php.)
 *
 * How the product is chosen:
 *  1. Only products with a SCHEDULED sale count: a Sale price plus a Schedule "to" date that is still
 *     in the future, and a "from" date that has already started (or no "from" date). A sale without an
 *     end date is ignored, because the countdown needs one.
 *     For a variable product, set the sale and schedule on a variation (Variations tab).
 *  2. If any of those products has the product tag "weekly-spotlight", only tagged ones are used.
 *  3. Among what is left, the sale that ends soonest wins.
 *  Nothing qualifies = the storefront hides the section.
 *
 * WooCommerce's Schedule has dates only: a sale ends at 11:59:59 PM (store time zone, Settings > General)
 * on the "to" date, and that is what the countdown counts down to.
 *
 * Endpoint (public, read-only): GET /wp-json/aliandabi/v1/spotlight
 *   -> { "product_id": 123, "variation_id": 0, "sale_from": "2026-12-16T00:00:00+00:00" | null,
 *        "sale_to": "2026-12-22T23:59:59-05:00", "sale_to_ts": 1766465999, "tagged": true }
 *   -> { "product_id": 0 } when nothing qualifies.
 * The storefront then loads name, images, prices and link from the normal Store API.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

const AA_SPOTLIGHT_TAG = 'weekly-spotlight';

add_action( 'rest_api_init', function () {
	register_rest_route( 'aliandabi/v1', '/spotlight', array(
		'methods'             => 'GET',
		'permission_callback' => '__return_true',
		'callback'            => 'aa_spotlight_response',
	) );
} );

function aa_spotlight_response() {
	$pick     = aa_spotlight_pick();
	$response = rest_ensure_response( $pick ? $pick : array( 'product_id' => 0 ) );
	$response->header( 'Cache-Control', 'public, max-age=60' );
	return $response;
}

/** Returns the chosen sale, or null. */
function aa_spotlight_pick() {
	if ( ! function_exists( 'wc_get_product' ) ) {
		return null;
	}
	$now = time();

	// Products and variations whose sale end date is still ahead, soonest first.
	$ids = get_posts( array(
		'post_type'        => array( 'product', 'product_variation' ),
		'post_status'      => 'publish',
		'fields'           => 'ids',
		'posts_per_page'   => 60,
		'no_found_rows'    => true,
		'suppress_filters' => true,
		'meta_key'         => '_sale_price_dates_to',
		'orderby'          => 'meta_value_num',
		'order'            => 'ASC',
		'meta_query'       => array(
			array(
				'key'     => '_sale_price_dates_to',
				'value'   => $now,
				'compare' => '>',
				'type'    => 'NUMERIC',
			),
		),
	) );

	$tagged = array();
	$others = array();
	$seen   = array();

	foreach ( $ids as $id ) {
		$item = wc_get_product( $id );
		if ( ! $item || '' === (string) $item->get_sale_price() || ! $item->is_on_sale() ) {
			continue; // no sale price, or the "from" date has not started yet
		}
		$to = $item->get_date_on_sale_to();
		if ( ! $to || $to->getTimestamp() <= $now ) {
			continue;
		}

		$is_variation = $item->is_type( 'variation' );
		$parent_id    = $is_variation ? $item->get_parent_id() : $item->get_id();
		if ( isset( $seen[ $parent_id ] ) ) {
			continue; // one entry per product: its soonest-ending variation (list is sorted)
		}
		$parent = $is_variation ? wc_get_product( $parent_id ) : $item;
		if ( ! $parent || 'publish' !== $parent->get_status() || 'hidden' === $parent->get_catalog_visibility() || ! $item->is_in_stock() ) {
			continue;
		}
		$seen[ $parent_id ] = true;

		$from  = $item->get_date_on_sale_from();
		$entry = array(
			'product_id'   => $parent_id,
			'variation_id' => $is_variation ? $item->get_id() : 0,
			'sale_from'    => $from ? $from->format( DATE_ATOM ) : null,
			'sale_to'      => $to->format( DATE_ATOM ),
			'sale_to_ts'   => $to->getTimestamp(),
			'tagged'       => has_term( AA_SPOTLIGHT_TAG, 'product_tag', $parent_id ),
		);
		if ( $entry['tagged'] ) {
			$tagged[] = $entry;
		} else {
			$others[] = $entry;
		}
	}

	$pool = $tagged ? $tagged : $others;
	return $pool ? $pool[0] : null;
}
