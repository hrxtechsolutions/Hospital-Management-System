import { useState } from "react";
import { money } from "./hospital-demo";
import { Icon } from "./ui";

export default function Invoice() {
  const [lines, setLines] = useState([{ name: "", amount: "" }]);
  const [discount, changeDiscount] = useState("0"),
    [tax, changeTax] = useState("0");
  const total = lines.reduce((n, r) => n + Math.round(Number(r.amount) * 100), 0);
  const discountCents = Math.round(Number(discount) * 100),
    taxCents = Math.round(((total - discountCents) * Number(tax)) / 100);
  const net = total - discountCents + taxCents;
  return (
    <>
      {lines.map((row, i) => (
        <div key={i} className="grid grid-cols-[1fr_30%_28px] items-end gap-2">
          <label>
            Service {i + 1}
            <input
              required
              maxLength={80}
              value={row.name}
              onChange={(e) =>
                setLines(lines.map((l, j) => (j === i ? { ...l, name: e.target.value } : l)))
              }
            />
          </label>
          <label>
            Price (₹)
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={row.amount}
              required
              onChange={(e) =>
                setLines(lines.map((l, j) => (j === i ? { ...l, amount: e.target.value } : l)))
              }
            />
          </label>
          <button
            aria-label={`Remove service ${i + 1}`}
            className="mb-3"
            type="button"
            disabled={lines.length === 1}
            onClick={() => setLines(lines.filter((_, j) => j !== i))}
          >
            <Icon name="close" />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="link justify-self-start"
        onClick={() => setLines([...lines, { name: "", amount: "" }])}
      >
        <Icon name="plus" size={16} />
        Add service
      </button>
      <div className="grid grid-cols-2 gap-3">
        <label>
          Discount (₹)
          <input
            type="number"
            min="0"
            step="0.01"
            max={total / 100}
            value={discount}
            onChange={(e) => changeDiscount(e.target.value)}
          />
        </label>
        <label>
          Tax (%)
          <input
            type="number"
            min="0"
            max="100"
            step="0.01"
            value={tax}
            onChange={(e) => changeTax(e.target.value)}
          />
        </label>
      </div>
      <div className="rounded-xl bg-canvas p-4">
        <p className="mb-2 text-sm text-muted">
          Subtotal {money(total)} · Tax {money(taxCents)}
        </p>
        <strong>Invoice total {money(net)}</strong>
      </div>
      <input type="hidden" name="name" value={lines.map((l) => l.name.trim()).join(", ")} />
      <input type="hidden" name="amount" value={(net / 100).toFixed(2)} />
      <input
        type="hidden"
        name="items"
        value={[
          ...lines.map((l) => `${l.name} · ${money(Math.round(+l.amount * 100))}`),
          `Discount: ${money(discountCents)}`,
          `Tax: ${money(taxCents)}`,
        ].join("\n")}
      />
    </>
  );
}
