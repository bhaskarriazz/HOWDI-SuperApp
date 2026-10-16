// V8__16 cart summary column (Shop, desktop). Lives outside ShopCatalogue on purpose: the S1 catalogue stays read-only
// (no cart/checkout behaviour); the App passes this in through ShopCatalogue's asideSlot with its existing cart state.
import { useEffect, useState } from "react";
import HowdiIcon from "./HowdiIcon.jsx";

const money = (value) => {
  const n = Number(value || 0);
  return n.toLocaleString("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: Number.isInteger(n) ? 0 : 2 });
};
function ProductImage({ src, alt, className = "" }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [src]);
  if (!src || broken) return <div className={`sc-img sc-img-empty ${className}`} role="img" aria-label={alt ? `${alt} (no image)` : "No image"}>No image</div>;
  return <img className={`sc-img ${className}`} src={src} alt={alt || ""} loading="lazy" onError={() => setBroken(true)} />;
}

export default function ShopCartSummary({ cart }) {
  if (!cart) return null;
  const first = cart.items[0];
  return (
    <section className="sc-v8-cart" aria-labelledby="sc-v8-cart-title">
      <header><h3 id="sc-v8-cart-title"><HowdiIcon name="cart" size={18} />Your cart ({cart.count})</h3>{cart.count ? <button type="button" className="sc-link" onClick={cart.onView}>View cart</button> : null}</header>
      {first ? (
        <>
          <div className="sc-v8-cart-line">
            <ProductImage src={first.image} alt={first.name} className="sc-v8-cart-img" />
            <span><b>{first.name}</b><small>{money(first.price)}{first.quantity > 1 ? ` × ${first.quantity}` : ""}</small></span>
          </div>
          {cart.items.length > 1 ? <p className="sc-v8-cart-more">+ {cart.items.length - 1} more {cart.items.length - 1 === 1 ? "item" : "items"}</p> : null}
          {/* Slide 7: subtotal carried on the checkout button ("Go to checkout · amount"). */}
          <button type="button" className="sc-btn sc-btn-primary sc-v8-checkout" onClick={cart.onCheckout}>Go to checkout<span aria-hidden="true"> · </span><span className="sc-sr">, subtotal </span>{money(cart.subtotal)}</button>
        </>
      ) : <p className="sc-v8-cart-empty">Your cart is empty. Saved pieces you add will show here.</p>}
    </section>
  );
}

