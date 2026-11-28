"use client";

type Lang = "darija" | "italian" | "english" | "french";

const LANGS: Record<Lang, { label: string; code: string; flag: string }> = {
  darija: {
    label: "Algerian Darija (الدارجة الجزائرية)",
    code: "DZ",
    flag: "dz",
  },
  italian: { label: "Italian", code: "IT", flag: "it" },
  english: { label: "English", code: "GB", flag: "gb" },
  french: { label: "French", code: "FR", flag: "fr" },
};

export function LanguageSelector({
  language,
  onChange,
}: {
  language: Lang;
  onChange: (lang: Lang) => void;
}) {
  return (
    <div className="card space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-amber-900 uppercase tracking-wide">
          Language
        </span>
        <span className="text-xs text-amber-500">{LANGS[language].code}</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {Object.entries(LANGS).map(([key, info]) => (
          <button
            key={key}
            onClick={() => onChange(key as Lang)}
            className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm border ${
              language === key
                ? "bg-amber-900 text-white border-amber-900"
                : "bg-white text-amber-700 border-amber-200 hover:bg-amber-50"
            }`}
          >
            <span>{info.flag.toUpperCase()}</span>
            <span>
              {info.code} — {info.label}
            </span>
            {language === key && <span className="ml-auto text-[10px]">✓</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
