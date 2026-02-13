FROM wordpress:6.4-php8.1-apache

# Install WooCommerce
RUN apt-get update && apt-get install -y unzip wget \
  && wget https://downloads.wordpress.org/plugin/woocommerce.8.5.2.zip \
  && unzip woocommerce.8.5.2.zip -d /usr/src/wordpress/wp-content/plugins/ \
  && rm woocommerce.8.5.2.zip \
  && chown -R www-data:www-data /usr/src/wordpress/wp-content/plugins/woocommerce

# Health check
HEALTHCHECK --interval=30s --timeout=3s \
  CMD curl -f http://localhost/ || exit 1
