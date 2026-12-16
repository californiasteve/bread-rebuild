<?php
/**
 * Removes only Loaf's own data.  The meeting list settings themselves are
 * shared with the Bread plugin and are deliberately kept.
 *
 * @package Loaf
 */
if (! defined('WP_UNINSTALL_PLUGIN')) {
    exit;
}
global $wpdb;
$loaf_names = $wpdb->get_col("SELECT option_name FROM {$wpdb->options} WHERE option_name LIKE 'loaf\\_pdf\\_%' OR option_name LIKE 'loaf\\_link\\_%'"); // phpcs:ignore
foreach ($loaf_names as $loaf_name) {
    $loaf_pdf = get_option($loaf_name);
    if (is_array($loaf_pdf) && ! empty($loaf_pdf['path']) && file_exists($loaf_pdf['path'])) {
        wp_delete_file($loaf_pdf['path']);
    }
    delete_option($loaf_name);
}
