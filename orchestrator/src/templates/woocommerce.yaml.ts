import {
	V1Deployment,
	V1Ingress,
	V1Job,
	V1PersistentVolumeClaim,
	V1Secret,
	V1Service,
	V1StatefulSet,
} from "@kubernetes/client-node";

export interface WooCommerceResources {
	deployment: V1Deployment;
	database: V1StatefulSet;
	mysqlService: V1Service;
	service: V1Service;
	ingress: V1Ingress;
	secrets: V1Secret;
	persistentVolumeClaim: V1PersistentVolumeClaim;
	initJob: V1Job;
}

export interface WooCommerceSecretValues {
	mysqlRootPassword: string;
	mysqlUser: string;
	mysqlPassword: string;
	wordpressUser: string;
	wordpressPassword: string;
	wordpressEmail: string;
}

export function generateWooCommerceResources(
	storeId: string,
	namespace: string,
	domain: string,
	secretsInput: WooCommerceSecretValues
): WooCommerceResources {
	const appLabels = { app: "wordpress", "store-id": storeId };
	const dbLabels = { app: "mysql", "store-id": storeId };

	const secrets: V1Secret = {
		metadata: { name: "store-secrets", namespace },
		type: "Opaque",
		stringData: {
			mysql_root_password: secretsInput.mysqlRootPassword,
			mysql_user: secretsInput.mysqlUser,
			mysql_password: secretsInput.mysqlPassword,
			wordpress_user: secretsInput.wordpressUser,
			wordpress_password: secretsInput.wordpressPassword,
			wordpress_email: secretsInput.wordpressEmail,
		},
	};

	// PVC for WordPress files
	const wpPVC: V1PersistentVolumeClaim = {
		metadata: { name: "wordpress-pvc", namespace },
		spec: {
			accessModes: ["ReadWriteOnce"],
			resources: { requests: { storage: "5Gi" } },
		},
	};

	// MySQL StatefulSet
	const database: V1StatefulSet = {
		metadata: { name: "mysql", namespace, labels: dbLabels },
		spec: {
			serviceName: "mysql",
			replicas: 1,
			selector: { matchLabels: { app: "mysql" } },
			template: {
				metadata: { labels: dbLabels },
				spec: {
					containers: [
						{
							name: "mysql",
							image: "mysql:8.0",
							env: [
								{ name: "MYSQL_ROOT_PASSWORD", valueFrom: { secretKeyRef: { name: "store-secrets", key: "mysql_root_password" } } },
								{ name: "MYSQL_DATABASE", value: "wordpress" },
								{ name: "MYSQL_USER", valueFrom: { secretKeyRef: { name: "store-secrets", key: "mysql_user" } } },
								{ name: "MYSQL_PASSWORD", valueFrom: { secretKeyRef: { name: "store-secrets", key: "mysql_password" } } },
							],
							ports: [{ containerPort: 3306 }],
							volumeMounts: [{ name: "mysql-data", mountPath: "/var/lib/mysql" }],
							resources: {
								requests: { memory: "512Mi", cpu: "250m" },
								limits: { memory: "1Gi", cpu: "500m" },
							},
						},
					],
				},
			},
			volumeClaimTemplates: [
				{
					metadata: { name: "mysql-data" },
					spec: {
						accessModes: ["ReadWriteOnce"],
						resources: { requests: { storage: "5Gi" } },
					},
				},
			],
		},
	};

	// Headless service for MySQL
	const mysqlService: V1Service = {
		metadata: { name: "mysql", namespace, labels: dbLabels },
		spec: {
			clusterIP: "None",
			ports: [{ port: 3306, targetPort: 3306 }],
			selector: dbLabels,
		},
	};

	// WordPress Deployment
	const deployment: V1Deployment = {
		metadata: { name: "wordpress", namespace, labels: appLabels },
		spec: {
			replicas: 1,
			selector: { matchLabels: appLabels },
			template: {
				metadata: { labels: appLabels },
				spec: {
					containers: [
						{
							name: "wordpress",
							image: "wordpress:6.0-apache",
							imagePullPolicy: "IfNotPresent",
							ports: [{ containerPort: 80 }],
							env: [
								{ name: "WORDPRESS_DB_HOST", value: "mysql:3306" },
								{ name: "WORDPRESS_DB_NAME", value: "wordpress" },
								{ name: "WORDPRESS_DB_USER", valueFrom: { secretKeyRef: { name: "store-secrets", key: "mysql_user" } } },
								{ name: "WORDPRESS_DB_PASSWORD", valueFrom: { secretKeyRef: { name: "store-secrets", key: "mysql_password" } } },
							],
							volumeMounts: [{ name: "wordpress-data", mountPath: "/var/www/html" }],
							resources: {
								requests: { memory: "512Mi", cpu: "250m" },
								limits: { memory: "1Gi", cpu: "500m" },
							},
							livenessProbe: {
								httpGet: { path: "/", port: 80 },
								initialDelaySeconds: 120,
								periodSeconds: 20,
								failureThreshold: 3,
							},
							readinessProbe: {
								httpGet: { path: "/", port: 80 },
								initialDelaySeconds: 60,
								periodSeconds: 15,
								failureThreshold: 8,
							},
						},
					],
					volumes: [{ name: "wordpress-data", persistentVolumeClaim: { claimName: "wordpress-pvc" } }],
				},
			},
		},
	};

	// Service
	const service: V1Service = {
		metadata: { name: "wordpress", namespace, labels: appLabels },
		spec: {
			type: "ClusterIP",
			ports: [{ port: 80, targetPort: 80 }],
			selector: appLabels,
		},
	};

	// Ingress
	const storefrontHost = `store-${storeId}.${domain}`;
	const ingress: V1Ingress = {
		metadata: { name: "wordpress", namespace, labels: appLabels },
		spec: {
			ingressClassName: "nginx",
			rules: [
				{
					host: storefrontHost,
					http: {
						paths: [
							{
								path: "/",
								pathType: "Prefix",
								backend: {
									service: {
										name: "wordpress",
										port: { number: 80 },
									},
								},
							},
						],
					},
				},
			],
		},
	};

	// Init Job - Automated WordPress and WooCommerce setup
	const initJob: V1Job = {
		metadata: { name: "woocommerce-init", namespace, labels: { "store-id": storeId } },
		spec: {
			backoffLimit: 5,
			template: {
				spec: {
					restartPolicy: "Never",
					containers: [
						{
							name: "init",
							image: "wordpress:cli-php8.2",
							securityContext: {
								runAsUser: 0,
								runAsGroup: 0,
							},
							env: [
								{ name: "WP_CLI_PHP_ARGS", value: "-d memory_limit=512M" },
								{ name: "WORDPRESS_DB_HOST", value: "mysql:3306" },
								{ name: "WORDPRESS_DB_NAME", value: "wordpress" },
								{ name: "WORDPRESS_DB_USER", valueFrom: { secretKeyRef: { name: "store-secrets", key: "mysql_user" } } },
								{ name: "WORDPRESS_DB_PASSWORD", valueFrom: { secretKeyRef: { name: "store-secrets", key: "mysql_password" } } },
								{ name: "WORDPRESS_USER", valueFrom: { secretKeyRef: { name: "store-secrets", key: "wordpress_user" } } },
								{ name: "WORDPRESS_PASSWORD", valueFrom: { secretKeyRef: { name: "store-secrets", key: "wordpress_password" } } },
								{ name: "WORDPRESS_EMAIL", valueFrom: { secretKeyRef: { name: "store-secrets", key: "wordpress_email" } } },
							],
							resources: {
								requests: { memory: "256Mi", cpu: "100m" },
								limits: { memory: "512Mi", cpu: "500m" },
							},
							command: ["/bin/sh"],
							args: [
								"-c",
								`
set -e
wp_cmd() {
	php -d memory_limit=512M /usr/local/bin/wp --allow-root --path=/var/www/html "$@"
}
echo "⏳ Preparing WordPress files..."
cd /var/www/html

# Wait for WordPress files to appear (from WordPress pod) or download if needed
if [ ! -f wp-load.php ]; then
	echo "Fixing permissions for WordPress files..."
	chown -R 33:33 /var/www/html || true
	chmod -R u+rwX,g+rwX /var/www/html || true
	echo "WordPress files not found, downloading..."
	wp_cmd core download --force
fi

if [ ! -f wp-config.php ]; then
	echo "Creating wp-config.php..."
	wp_cmd config create \\
		--dbname="$WORDPRESS_DB_NAME" \\
		--dbuser="$WORDPRESS_DB_USER" \\
		--dbpass="$WORDPRESS_DB_PASSWORD" \\
		--dbhost="$WORDPRESS_DB_HOST" \\
		--extra-php="define( 'MYSQL_CLIENT_FLAGS', MYSQLI_CLIENT_SSL_DONT_VERIFY_SERVER_CERT );" \\
		--skip-check
fi

echo "⏳ Waiting for MySQL to be ready..."
db_ready() {
	php -r '
		$host = getenv("WORDPRESS_DB_HOST");
		$user = getenv("WORDPRESS_DB_USER");
		$pass = getenv("WORDPRESS_DB_PASSWORD");
		$db = getenv("WORDPRESS_DB_NAME");
		$port = 3306;
		if (strpos($host, ":") !== false) {
			list($host, $port) = explode(":", $host, 2);
		}
		$mysqli = mysqli_init();
		mysqli_options($mysqli, MYSQLI_OPT_SSL_VERIFY_SERVER_CERT, false);
		if (!@mysqli_real_connect($mysqli, $host, $user, $pass, $db, (int)$port, null, MYSQLI_CLIENT_SSL_DONT_VERIFY_SERVER_CERT)) {
			exit(1);
		}
		exit(0);
	'
}
i=1
while [ $i -le 60 ]; do
	if db_ready; then
		echo "✓ MySQL is ready"
		break
	fi
	echo "Attempt $i/60..."
	i=$((i + 1))
	sleep 5
done

if ! db_ready; then
	echo "❌ MySQL not ready after waiting"
	exit 1
fi

if ! wp_cmd core is-installed 2>/dev/null; then
	echo "📥 Installing WordPress..."
	wp_cmd core install \\
		--url="http://store-${storeId}.${domain}" \\
		--title="WooCommerce Store" \\
		--admin_user="$WORDPRESS_USER" \\
		--admin_password="$WORDPRESS_PASSWORD" \\
		--admin_email="$WORDPRESS_EMAIL" \\
		--skip-email
fi

# Install WooCommerce
echo "📦 Installing WooCommerce plugin..."
if ! wp_cmd plugin is-installed woocommerce 2>/dev/null; then
	wp_cmd plugin install woocommerce --activate
fi

# Activate WooCommerce
echo "🔌 Activating WooCommerce..."
wp_cmd plugin activate woocommerce 2>/dev/null || true

# Configure WooCommerce
echo "⚙️  Configuring WooCommerce..."
wp_cmd option update woocommerce_store_address "123 Main St"
wp_cmd option update woocommerce_store_city "Test City"
wp_cmd option update woocommerce_store_postcode "12345"
wp_cmd option update woocommerce_store_country "US"
wp_cmd option update woocommerce_default_country "US"
wp_cmd option update woocommerce_currency "USD"

# Enable Cash on Delivery payment
wp_cmd option update woocommerce_cod_settings '{"enabled":"yes"}' 2>/dev/null || true

# Set default payment method
wp_cmd option update woocommerce_default_gateway "cod"

# Create sample products for testing
echo "📦 Creating sample products..."

# Create "Blue Shirt" product
PRODUCT_ID_1=$(wp_cmd post create --post_type=product --post_title="Blue Shirt" --post_status=publish --porcelain 2>/dev/null | head -1)
if [ -n "$PRODUCT_ID_1" ]; then
	wp_cmd post meta add "$PRODUCT_ID_1" _virtual 0 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_1" _downloadable 0 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_1" _regular_price 29.99 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_1" _price 29.99 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_1" _sale_price "" 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_1" _purchase_note "" 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_1" _featured 0 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_1" _weight "" 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_1" _length "" 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_1" _width "" 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_1" _height "" 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_1" _sku "BLUE-SHIRT-001" 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_1" _visibility visible 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_1" _catalog_visibility visible 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_1" _stock_status instock 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_1" _manage_stock no 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_1" _backorders no 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_1" _purchasable yes 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_1" _sold_individually no 2>/dev/null || true
	
	# Assign to Uncategorized product category
	PRODUCT_CAT_ID=$(wp_cmd term list product_cat --field=term_id --slug=uncategorized 2>/dev/null | head -1)
	if [ -n "$PRODUCT_CAT_ID" ]; then
		wp_cmd post term add "$PRODUCT_ID_1" product_cat "$PRODUCT_CAT_ID" 2>/dev/null || true
	fi
	
	echo "✓ Created Blue Shirt (ID: $PRODUCT_ID_1, Price: \$29.99)"
fi

# Create "Red Hat" product
PRODUCT_ID_2=$(wp_cmd post create --post_type=product --post_title="Red Hat" --post_status=publish --porcelain 2>/dev/null | head -1)
if [ -n "$PRODUCT_ID_2" ]; then
	wp_cmd post meta add "$PRODUCT_ID_2" _virtual 0 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_2" _downloadable 0 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_2" _regular_price 14.99 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_2" _price 14.99 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_2" _sale_price "" 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_2" _purchase_note "" 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_2" _featured 0 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_2" _weight "" 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_2" _length "" 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_2" _width "" 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_2" _height "" 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_2" _sku "RED-HAT-001" 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_2" _visibility visible 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_2" _catalog_visibility visible 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_2" _stock_status instock 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_2" _manage_stock no 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_2" _purchasable yes 2>/dev/null || true
	wp_cmd post meta add "$PRODUCT_ID_2" _sold_individually no 2>/dev/null || true
	
	# Assign to Uncategorized product category
	PRODUCT_CAT_ID=$(wp_cmd term list product_cat --field=term_id --slug=uncategorized 2>/dev/null | head -1)
	if [ -n "$PRODUCT_CAT_ID" ]; then
		wp_cmd post term add "$PRODUCT_ID_2" product_cat "$PRODUCT_CAT_ID" 2>/dev/null || true
	fi
	
	echo "✓ Created Red Hat (ID: $PRODUCT_ID_2, Price: \$14.99)"
fi

# Set up pages
echo "📄 Setting up pages..."
SHOP_PAGE=$(wp_cmd post list --post_type=page --name=shop --field=ID 2>/dev/null | head -1)
if [ -z "$SHOP_PAGE" ]; then
	SHOP_PAGE=$(wp_cmd post create --post_type=page --post_title="Shop" --post_status=publish --porcelain 2>/dev/null | head -1)
fi

if [ -n "$SHOP_PAGE" ]; then
	wp_cmd option update woocommerce_shop_page_id "$SHOP_PAGE" 2>/dev/null || true
	echo "✓ Shop page configured (Page ID: $SHOP_PAGE)"
fi

# Set permalink structure (required for WooCommerce)
echo "🔗 Configuring permalinks..."
wp_cmd rewrite structure '/%postname%/' --hard 2>/dev/null || true
wp_cmd rewrite flush --hard 2>/dev/null || true
echo "✓ Permalinks configured"

echo "✅ WooCommerce setup complete!"
				`,
							],
							volumeMounts: [{ name: "wordpress-data", mountPath: "/var/www/html" }],
						},
					],
					volumes: [{ name: "wordpress-data", persistentVolumeClaim: { claimName: "wordpress-pvc" } }],
				},
			},
		},
	};

	return {
		deployment,
		database,
		mysqlService,
		service,
		ingress,
		secrets,
		persistentVolumeClaim: wpPVC,
		initJob,
	};
}
