import { useState } from 'react';
import { Copy, Check } from 'lucide-react';

interface ParsedInspection {
  entityType?: string;
  entityId?: number;
  uuid?: string;
  invisible?: boolean;
  isMarker?: boolean;
  isSmall?: boolean;
  position?: { x: number; y: number; z: number };
  previousPosition?: { x: number; y: number; z: number };
  reportedVelocity?: { x: number; y: number; z: number };
  observedDeltaPerTick?: { x: number; y: number; z: number };
  equippedHead?: {
    present?: boolean;
    itemId?: string;
    displayName?: string;
    customId?: string;
    profileName?: string;
    textureSha256?: string;
    textureUrl?: string;
    decodedTextureJson?: string;
    textureBase64?: string;
  };
}

const FORMAT_EXAMPLE = `{
  "entityType": "minecraft:armor_stand",
  "entityId": 10421,
  "uuid": "00000000-0000-0000-0000-000000000000",
  "invisible": true,
  "isMarker": false,
  "isSmall": false,
  "position": { "x": 14.25, "y": 71.40, "z": -38.12 },
  "previousPosition": { "x": 14.01, "y": 71.12, "z": -38.20 },
  "reportedVelocity": { "x": 0.0, "y": 0.0, "z": 0.0 },
  "observedDeltaPerTick": { "x": 0.24, "y": 0.28, "z": 0.08 },
  "equippedHead": {
    "present": true,
    "itemId": "minecraft:player_head",
    "displayName": "EXAMPLE_PLACEHOLDER",
    "customId": "",
    "profileName": "",
    "textureSha256": "REPLACE_WITH_REAL_HASH_FROM_BBP_COPY",
    "textureUrl": ""
  }
}`;

export function InspectorView() {
  const [rawInput, setRawInput] = useState('');
  const [copied, setCopied] = useState(false);

  let parsed: ParsedInspection | null = null;
  let parseError = '';
  if (rawInput.trim()) {
    try {
      parsed = JSON.parse(rawInput) as ParsedInspection;
    } catch {
      parseError = 'Input is not valid JSON. Paste the exact output from /bbp copy.';
    }
  }

  const head = parsed?.equippedHead;
  const generatedSignature = parsed
    ? JSON.stringify(
        {
          verifiedSignatures: [
            {
              label: 'Year of the Seal Beach Ball',
              entityType: parsed.entityType ?? 'minecraft:armor_stand',
              requireInvisible: Boolean(parsed.invisible),
              headItemId: head?.itemId ?? 'minecraft:player_head',
              textureSha256: head?.textureSha256 ?? '',
              textureUrlContains: head?.textureUrl
                ? head.textureUrl.split('/').pop() ?? ''
                : '',
              customId: head?.customId ?? '',
              displayNameContains: '',
            },
          ],
        },
        null,
        2
      )
    : '';

  const copySnippet = async () => {
    if (!generatedSignature) return;
    await navigator.clipboard.writeText(generatedSignature);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1
            className="text-2xl font-bold tracking-tight text-slate-900"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Development Inspector Decoder
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Paste the JSON report copied by <span className="font-mono text-xs">/bbp copy</span>{' '}
            in-game to inspect captured entity properties and generate a verified{' '}
            <span className="font-mono text-xs">beachballpredictor.json</span> signature.
          </p>
        </div>
        <button
          onClick={() => setRawInput(FORMAT_EXAMPLE)}
          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Load Example Schema
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 space-y-2">
          <label className="text-xs font-semibold text-slate-700 block">
            Raw Inspector JSON (/bbp copy)
          </label>
          <textarea
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            placeholder="Paste the JSON report copied from Minecraft here..."
            rows={18}
            className="w-full p-4 font-mono text-xs leading-relaxed text-slate-100 bg-slate-950 border border-slate-800 rounded-xl focus:outline-none focus:border-teal-500 code-scroll"
          />
          {parseError && <p className="text-xs text-rose-700">{parseError}</p>}
        </div>

        <div className="lg:col-span-6 space-y-5">
          {!parsed ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-4">
              <h2 className="text-sm font-semibold text-slate-900">
                How to capture a real report in-game
              </h2>
              <ol className="space-y-2.5 text-xs text-slate-600 list-decimal list-inside leading-relaxed">
                <li>
                  Enable <strong>Development Mode</strong> in{' '}
                  <span className="font-mono text-slate-800">/bbp config</span> (disabled by
                  default).
                </li>
                <li>
                  Bounce a Bouncy Beach Ball during Hypixel SkyBlock’s Year of the Seal event.
                </li>
                <li>
                  Aim at the airborne ball and press <strong>I</strong> (or run{' '}
                  <span className="font-mono text-slate-800">/bbp inspect nearest</span>).
                </li>
                <li>
                  Run <span className="font-mono text-slate-800">/bbp copy</span> and paste the
                  clipboard JSON into the left panel.
                </li>
              </ol>
            </div>
          ) : (
            <>
              <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
                {[
                  ['Entity Type', parsed.entityType ?? '—'],
                  ['Entity ID / UUID', `${parsed.entityId ?? '—'} · ${parsed.uuid ?? '—'}`],
                  [
                    'Flags',
                    `invisible=${String(parsed.invisible)} · marker=${String(parsed.isMarker)} · small=${String(parsed.isSmall)}`,
                  ],
                  ['Head Item', `${head?.itemId ?? 'none'} (${head?.displayName || 'unnamed'})`],
                  ['Custom ID (NBT)', head?.customId || 'Not present on airborne entity'],
                  ['Texture SHA-256', head?.textureSha256 || 'Not present'],
                  ['Texture URL', head?.textureUrl || 'Not present'],
                  [
                    'Observed Tick Delta',
                    parsed.observedDeltaPerTick
                      ? `(${parsed.observedDeltaPerTick.x}, ${parsed.observedDeltaPerTick.y}, ${parsed.observedDeltaPerTick.z})`
                      : '—',
                  ],
                ].map(([label, value]) => (
                  <div key={label} className="px-4 py-2.5 flex items-baseline gap-4 text-xs">
                    <span className="text-slate-500 w-36 shrink-0">{label}</span>
                    <span className="font-mono text-slate-900 break-all tabular-nums">{value}</span>
                  </div>
                ))}
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-300">
                    Generated beachballpredictor.json snippet
                  </span>
                  <button
                    onClick={copySnippet}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <pre className="p-4 text-xs font-mono text-teal-200 overflow-x-auto leading-relaxed code-scroll">
                  {generatedSignature}
                </pre>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
