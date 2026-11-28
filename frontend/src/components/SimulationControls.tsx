"use client";

type SimPhrase = { it: string; darija?: string };

const SIM_PHRASES: SimPhrase[] = [
  {
    it: "Buonasera, vorrei una pizza Margherita.",
    darija: "مساء الخير، حبيت نطلب بيتزا مارغريتا.",
  },
  { it: "Vorrei anche una Coca-Cola.", darija: "حبيت كمان كوكا كولا." },
  {
    it: "Anzi, invece della Margherita vorrei una Diavola.",
    darija: "معذرة، بدلا من مارغريتا حبيت ديافولا.",
  },
  { it: "Vorrei la consegna, per favore.", darija: "حبيت توصيل إلى البيت." },
  {
    it: "Mi chiamo Mario Rossi, abito in Via Roma 1.",
    darija: "إسمي ماريو روسي، دارتي في طريق روما 1.",
  },
  {
    it: "Sì, confermo l'ordine.",
    darija: "صح، نأكد الطلب.",
  },
];

export function SimulationControls({
  language,
  onStart,
  onPause,
  onRestart,
  onSendPhrase,
  active,
  index,
  total,
}: {
  language: string;
  onStart: () => void;
  onPause: () => void;
  onRestart: () => void;
  onSendPhrase: (it: string) => void;
  active: boolean;
  index: number;
  total: number;
}) {
  return (
    <div className="card space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-amber-900 uppercase tracking-wide">
          Italian Customer Simulation
        </span>
        <span
          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
            active
              ? "bg-emerald-100 text-emerald-700"
              : "bg-amber-100 text-amber-700"
          }`}
        >
          {active ? "On" : "Off"}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {active ? (
          <>
            <button
              onClick={onPause}
              disabled={index === 0}
              className="btn-outline text-xs py-2"
            >
              Pause
            </button>
            <button onClick={onRestart} className="btn-outline text-xs py-2">
              Restart
            </button>
          </>
        ) : (
          <button
            onClick={onStart}
            className="btn-primary text-xs py-2 w-full"
          >
            Start Simulation
          </button>
        )}
      </div>

      <div className="border-t border-amber-100 pt-3">
        <div className="text-xs text-amber-600 mb-1">
          {index + 1} / {total}
        </div>
        <button
          onClick={() => onSendPhrase(SIM_PHRASES[index].it)}
          disabled={!active}
          className="w-full text-left py-2 px-3 rounded-lg border border-amber-200 bg-amber-50 text-amber-900 text-sm font-medium hover:bg-amber-100 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {SIM_PHRASES[index].it}
        </button>
        {language === "darija" && SIM_PHRASES[index].darija && (
          <div className="text-[11px] text-amber-500 mt-1 italic" dir="auto">
            {SIM_PHRASES[index].darija}
          </div>
        )}
      </div>
    </div>
  );
}
