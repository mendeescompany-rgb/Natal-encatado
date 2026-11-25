require("dotenv").config();
const express = require("express");
const axios = require("axios");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, "data");
const ORDERS_FILE = path.join(DATA_DIR, "orders.json");

fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(ORDERS_FILE)) fs.writeFileSync(ORDERS_FILE, "[]");

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const PRODUCTS = {
  pequena: { name: "Árvore de Natal Pequena", price: 89.99 },
  media: { name: "Árvore de Natal Média", price: 99.99 },
  grande: { name: "Árvore de Natal Grande", price: 149.99 }
};

function readOrders() {
  try { return JSON.parse(fs.readFileSync(ORDERS_FILE, "utf8")); }
  catch { return []; }
}
function saveOrders(orders) {
  fs.writeFileSync(ORDERS_FILE, JSON.stringify(orders, null, 2));
}

app.post("/api/create-payment", async (req, res) => {
  try {
    if (!process.env.MERCADO_PAGO_ACCESS_TOKEN ||
        process.env.MERCADO_PAGO_ACCESS_TOKEN.includes("COLE_SEU")) {
      return res.status(503).json({ error: "A loja ainda não configurou o Mercado Pago." });
    }

    const { customer, items } = req.body || {};
    if (!customer || !customer.name || !customer.email || !customer.phone ||
        !customer.address || !Array.isArray(items) || !items.length) {
      return res.status(400).json({ error: "Confira seus dados e os produtos." });
    }

    let total = 0;
    const description = [];
    for (const item of items) {
      const product = PRODUCTS[item.id];
      const quantity = Math.max(1, Math.min(20, Number(item.quantity) || 1));
      if (!product) return res.status(400).json({ error: "Produto inválido." });
      total += product.price * quantity;
      description.push(`${quantity}x ${product.name}`);
    }

    const orderId = crypto.randomUUID();
    const payload = {
      transaction_amount: Number(total.toFixed(2)),
      description: description.join(", "),
      payment_method_id: "pix",
      payer: {
        email: String(customer.email).trim(),
        first_name: String(customer.name).trim(),
        phone: { number: String(customer.phone).trim() }
      },
      external_reference: orderId,
      notification_url: process.env.PUBLIC_BASE_URL
        ? `${process.env.PUBLIC_BASE_URL.replace(/\/$/, "")}/api/webhook`
        : undefined
    };

    const response = await axios.post("https://api.mercadopago.com/v1/payments", payload, {
      headers: {
        Authorization: `Bearer ${process.env.MERCADO_PAGO_ACCESS_TOKEN}`,
        "Content-Type": "application/json",
        "X-Idempotency-Key": orderId
      }
    });

    const payment = response.data;
    const tx = payment.point_of_interaction?.transaction_data || {};
    const orders = readOrders();
    orders.push({
      id: orderId, paymentId: payment.id, status: payment.status,
      total: Number(total.toFixed(2)), customer, items,
      createdAt: new Date().toISOString()
    });
    saveOrders(orders);

    res.json({
      orderId, paymentId: payment.id, status: payment.status,
      qrCode: tx.qr_code, qrCodeBase64: tx.qr_code_base64,
      ticketUrl: tx.ticket_url
    });
  } catch (error) {
    console.error("Erro ao criar pagamento:", error.response?.data || error.message);
    res.status(500).json({ error: "Não foi possível gerar o PIX. Tente novamente." });
  }
});

app.get("/api/payment-status/:id", async (req, res) => {
  try {
    const orders = readOrders();
    const order = orders.find(o => o.id === req.params.id);
    if (!order) return res.status(404).json({ error: "Pedido não encontrado." });
    const response = await axios.get(`https://api.mercadopago.com/v1/payments/${order.paymentId}`, {
      headers: { Authorization: `Bearer ${process.env.MERCADO_PAGO_ACCESS_TOKEN}` }
    });
    const status = response.data.status;
    order.status = status;
    saveOrders(orders);
    res.json({ status });
  } catch (error) {
    res.status(500).json({ error: "Não foi possível consultar o pagamento." });
  }
});

app.post("/api/webhook", (req, res) => {
  // O status é confirmado consultando a API do Mercado Pago; não confiar apenas no webhook.
  res.sendStatus(200);
});

app.get("*", (req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.listen(PORT, () => console.log(`Natal Encantado rodando na porta ${PORT}`));
