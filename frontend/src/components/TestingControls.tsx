"use client";

export function TestingControls({
  onResetConversation,
  onResetOrder,
  onTestConnection,
  error,
}: {
  onResetConversation: () => void;
  onResetOrder: () => void;
  onTestConnection: () => Promise<void>;
  error: string | null;
}) {
  return (
    <div className="card space-y-3">
      <h2 className="text-sm font-semibold text-amber-900 mb-2 uppercase tracking-wide">
        Test Controls
      </h2>
      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={onResetConversation}
          className="btn-outline text-xs py-2"
        >
          Reset Conversation
        </button>
        <button
          onClick={onResetOrder}
          className="btn-outline text-xs py-2"
        >
          Reset Order
        </button>
        <button
          onClick={onTestConnection}
          className="btn-outline text-xs py-2"
        >
          Test Connection
        </button>
      </div>
      {error && (
        <div className="bg-rose-50 border border-rose-100 text-rose-800 rounded-xl p-3 text-sm">
          <span className="font-semibold">Technical error:</span>{" "}
          {error}
        </div>
      )}
    </div>
  );
}
