"use client";

import type { OrderSummary } from "@/lib/api";

type Item = OrderSummary["items"][number];

export function OrderPanel({ order }: { order: OrderSummary | null }) {
  if (!order) {
    return (
      <div className="card">
        <h2 className="text-sm font-semibold text-amber-900 mb-3 uppercase tracking-wide">
          Order
        </h2>
        <p className="text-sm text-amber-600">No active order.</p>
      </div>
    );
  }

  return (
    <div className="card space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-amber-900 mb-3 uppercase tracking-wide">
          Your Order
        </h2>
        <span className="text-xs font-medium text-amber-500">
          Status: {order.status}
        </span>
      </div>

      <div className="space-y-2">
        {order.items.length === 0 ? (
          <p className="text-sm text-amber-600">No items.</p>
        ) : (
          order.items.map((item: Item) => (
            <div key={item.id} className="flex items-center justify-between gap-3 text-sm border-b border-amber-50 pb-1 last:border-0">
              <div className="flex-1">
                <div className="font-semibold text-amber-900">
                  {item.product}{item.size ? ` (${item.size})` : ""}
                </div>
                <div className="text-amber-600 text-xs">
                  x{item.quantity}{item.modifiers.length ? ` · ${item.modifiers.join(", ")}` : ""}
                </div>
              </div>
              <div className="text-amber-800 font-mono text-sm text-right">
                €{item.lineTotal.toFixed(2)}
              </div>
            </div>
          ))
        )}
      </div>

      <div className="border-t border-amber-100 pt-3 space-y-1">
        <div className="flex justify-between text-sm">
          <span className="text-amber-600">Subtotal</span>
          <span className="text-amber-800 font-mono">€{order.subtotal.toFixed(2)}</span>
        </div>
        <div className="flex justify-between text-sm">
          <span className="text-amber-600">Delivery</span>
          <span className="text-amber-800 font-mono">
            €{order.deliveryFee.toFixed(2)}
          </span>
        </div>
        <div className="flex justify-between text-sm font-semibold text-amber-900">
          <span>Total</span>
          <span className="font-bold">€{order.total.toFixed(2)}</span>
        </div>
      </div>

      {order.customerName && (
        <div className="text-xs text-amber-500">
          {order.customerName} - {order.customerPhone}
          {order.deliveryAddress ? ` · ${order.deliveryAddress}` : ""}
        </div>
      )}
    </div>
  );
}
