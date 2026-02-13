const express = require("express");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.json());

// Mock product data
const products = [
  {
    id: "1",
    title: "Laptop",
    description: "High-performance laptop",
    price: 1299.99,
    image: "https://via.placeholder.com/300x300?text=Laptop",
  },
  {
    id: "2",
    title: "Headphones",
    description: "Noise-cancelling headphones",
    price: 199.99,
    image: "https://via.placeholder.com/300x300?text=Headphones",
  },
  {
    id: "3",
    title: "Keyboard",
    description: "Mechanical keyboard",
    price: 149.99,
    image: "https://via.placeholder.com/300x300?text=Keyboard",
  },
  {
    id: "4",
    title: "Mouse",
    description: "Wireless mouse",
    price: 49.99,
    image: "https://via.placeholder.com/300x300?text=Mouse",
  },
];

// Mock orders
const orders = [];

// API Endpoints

// Get all products
app.get("/api/products", (req, res) => {
  res.json(products);
});

// Get single product
app.get("/api/products/:id", (req, res) => {
  const product = products.find((p) => p.id === req.params.id);
  if (!product) return res.status(404).json({ error: "Product not found" });
  res.json(product);
});

// Create order
app.post("/api/orders", (req, res) => {
  const { items, customerEmail } = req.body;
  const order = {
    id: `order-${Date.now()}`,
    items,
    customerEmail,
    total: items.reduce((sum, item) => sum + item.price * item.quantity, 0),
    status: "completed",
    createdAt: new Date().toISOString(),
  };
  orders.push(order);
  res.status(201).json(order);
});

// Get orders
app.get("/api/orders", (req, res) => {
  res.json(orders);
});

// Health check
app.get("/health", (req, res) => {
  res.json({ status: "healthy", version: "1.0.0" });
});

// Serve storefront UI
app.get("/", (req, res) => {
  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Medusa Store</title>
      <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #f5f5f5; }
        header { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 2rem; text-align: center; }
        .container { max-width: 1200px; margin: 2rem auto; padding: 0 1rem; }
        .products { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 2rem; }
        .product { background: white; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.1); transition: transform 0.3s; }
        .product:hover { transform: translateY(-5px); box-shadow: 0 8px 16px rgba(0,0,0,0.15); }
        .product img { width: 100%; height: 200px; object-fit: cover; }
        .product-info { padding: 1rem; }
        .product-title { font-weight: bold; font-size: 1.1rem; margin-bottom: 0.5rem; }
        .product-price { color: #667eea; font-size: 1.3rem; font-weight: bold; margin-bottom: 1rem; }
        .product-desc { color: #666; font-size: 0.9rem; margin-bottom: 1rem; }
        .btn { background: #667eea; color: white; border: none; padding: 0.75rem 1.5rem; border-radius: 4px; cursor: pointer; font-weight: bold; transition: background 0.3s; }
        .btn:hover { background: #764ba2; }
        #loading { text-align: center; padding: 2rem; }
        .error { color: #dc3545; padding: 1rem; background: #f8d7da; border-radius: 4px; margin-bottom: 1rem; }
      </style>
    </head>
    <body>
      <header>
        <h1>🏪 Medusa Store</h1>
        <p>Modern Headless Commerce Platform</p>
      </header>
      <div class="container">
        <div id="loading">Loading products...</div>
        <div id="error"></div>
        <div class="products" id="products"></div>
      </div>
      <script>
        (async () => {
          try {
            const res = await fetch('/api/products');
            const products = await res.json();
            const html = products.map(p => \`
              <div class="product">
                <img src="\${p.image}" alt="\${p.title}">
                <div class="product-info">
                  <div class="product-title">\${p.title}</div>
                  <div class="product-desc">\${p.description}</div>
                  <div class="product-price">$\${p.price.toFixed(2)}</div>
                  <button class="btn" onclick="alert('Add to cart: \${p.title}')">🛒 Add to Cart</button>
                </div>
              </div>
            \`).join('');
            document.getElementById('products').innerHTML = html;
            document.getElementById('loading').remove();
          } catch (e) {
            document.getElementById('products').remove();
            document.getElementById('loading').innerHTML = '';
            document.getElementById('error').innerHTML = \`<div class="error">Failed to load products: \${e.message}</div>\`;
          }
        })();
      </script>
    </body>
    </html>
  `);
});

app.listen(3000, () => {
  console.log("🚀 Store running on port 3000");
});
