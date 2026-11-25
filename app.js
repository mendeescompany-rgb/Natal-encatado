const catalog = {
  pequena: { name: "Árvore de Natal Pequena", price: 89.99 },
  media: { name: "Árvore de Natal Média", price: 99.99 },
  grande: { name: "Árvore de Natal Grande", price: 149.99 }
};
const cart = {};
const money = n => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function addToCart(id) {
  cart[id] = (cart[id] || 0) + 1;
  renderCart();
  document.getElementById("pedido").scrollIntoView({ behavior: "smooth" });
}
function removeFromCart(id) {
  delete cart[id];
  renderCart();
}
function renderCart() {
  const holder = document.getElementById("cart-items");
  const ids = Object.keys(cart);
  holder.innerHTML = "";
  if (!ids.length) holder.innerHTML = '<p class="empty">Sua sacola está vazia.</p>';
  let total = 0;
  ids.forEach(id => {
    const item = catalog[id], qty = cart[id], subtotal = item.price * qty;
    total += subtotal;
    const line = document.createElement("div");
    line.className = "cart-line";
    const label = document.createElement("span");
    label.textContent = `${qty}x ${item.name} — ${money(subtotal)}`;
    const remove = document.createElement("button");
    remove.type = "button"; remove.textContent = "Remover";
    remove.addEventListener("click", () => removeFromCart(id));
    line.append(label, remove); holder.append(line);
  });
  document.getElementById("total").textContent = money(total);
}
document.getElementById("checkout-form").addEventListener("submit", async event => {
  event.preventDefault();
  const ids = Object.keys(cart);
  if (!ids.length) return alert("Adicione pelo menos um produto à sacola.");
  const form = event.currentTarget;
  const button = document.getElementById("pay-button");
  const result = document.getElementById("payment-result");
  button.disabled = true; button.textContent = "Gerando PIX...";
  result.hidden = true;
  const data = new FormData(form);
  const customer = {
    name: data.get("name"), email: data.get("email"),
    phone: data.get("phone"), address: data.get("address")
  };
  const items = ids.map(id => ({ id, quantity: cart[id] }));
  try {
    const response = await fetch("/api/create-payment", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customer, items })
    });
    const payment = await response.json();
    if (!response.ok) throw new Error(payment.error || "Falha ao gerar pagamento.");
    result.hidden = false;
    result.innerHTML = "<strong>PIX gerado!</strong><p>Escaneie o QR Code ou copie o código abaixo para pagar.</p>";
    if (payment.qrCodeBase64) {
      const img = document.createElement("img");
      img.alt = "QR Code PIX";
      img.src = `data:image/png;base64,${payment.qrCodeBase64}`;
      result.append(img);
    }
    if (payment.qrCode) {
      const copy = document.createElement("button");
      copy.type = "button"; copy.textContent = "Copiar código PIX";
      copy.addEventListener("click", async () => {
        await navigator.clipboard.writeText(payment.qrCode);
        copy.textContent = "Código copiado!";
      });
      result.append(copy);
      const code = document.createElement("p"); code.textContent = payment.qrCode; result.append(code);
    }
    if (payment.ticketUrl) {
      const link = document.createElement("a");
      link.href = payment.ticketUrl; link.target = "_blank";
      link.rel = "noopener"; link.textContent = "Abrir pagamento no Mercado Pago";
      result.append(link);
    }
    const status = document.createElement("p");
    status.textContent = "Status: aguardando pagamento";
    result.append(status);
    const check = async () => {
      try {
        const r = await fetch(`/api/payment-status/${payment.orderId}`);
        const s = await r.json();
        status.textContent = `Status do pagamento: ${s.status || "em análise"}`;
        if (s.status === "approved") clearInterval(timer);
      } catch {}
    };
    const timer = setInterval(check, 10000);
  } catch (error) {
    result.hidden = false; result.textContent = error.message;
  } finally {
    button.disabled = false; button.textContent = "Gerar PIX com Mercado Pago";
  }
});
document.getElementById("year").textContent = new Date().getFullYear();
renderCart();