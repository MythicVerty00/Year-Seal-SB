import { useMemo, useState } from 'react';
import { Copy, Check, Search, FileCode2, FileText } from 'lucide-react';
import { ModFileEntry } from '../modProject/types';

interface ProjectFilesViewProps {
  files: ModFileEntry[];
}

export function ProjectFilesView({ files }: ProjectFilesViewProps) {
  const [query, setQuery] = useState('');
  const [selectedPath, setSelectedPath] = useState(files[0]?.path ?? '');
  const [copied, setCopied] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return files;
    return files.filter(
      (f) =>
        f.path.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q) ||
        f.summary.toLowerCase().includes(q)
    );
  }, [files, query]);

  const activeFile = files.find((f) => f.path === selectedPath) ?? filtered[0] ?? files[0];

  const grouped = useMemo(() => {
    const map = new Map<string, ModFileEntry[]>();
    for (const file of filtered) {
      const list = map.get(file.category) ?? [];
      list.push(file);
      map.set(file.category, list);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const handleCopy = async () => {
    if (!activeFile) return;
    await navigator.clipboard.writeText(activeFile.content);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1
          className="text-2xl font-bold tracking-tight text-slate-900"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Standalone Project Files
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Every Java source file, Gradle build script, unit test, and metadata resource generated
          with your selected Bazaar Flipper versions.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Sidebar file list */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-3 border-b border-slate-200">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter files…"
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-teal-600"
              />
            </div>
          </div>

          <div className="max-h-[600px] overflow-y-auto divide-y divide-slate-100">
            {grouped.map(([category, groupFiles]) => (
              <div key={category} className="p-2">
                <div className="px-2 py-1 text-[11px] font-semibold text-slate-500">
                  {category}
                </div>
                <div className="space-y-0.5">
                  {groupFiles.map((file) => {
                    const name = file.path.split('/').pop() ?? file.path;
                    const isSelected = activeFile?.path === file.path;
                    const Icon = file.language === 'java' ? FileCode2 : FileText;
                    return (
                      <button
                        key={file.path}
                        onClick={() => setSelectedPath(file.path)}
                        className={`w-full text-left px-2.5 py-2 rounded-md flex items-center gap-2 transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-teal-50 text-teal-900 font-medium'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <Icon
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isSelected ? 'text-teal-700' : 'text-slate-400'
                          }`}
                        />
                        <span className="text-xs font-mono truncate">{name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            {grouped.length === 0 && (
              <div className="p-6 text-center text-xs text-slate-500">
                No project files match “{query}”.
              </div>
            )}
          </div>
        </div>

        {/* Code viewer */}
        {activeFile && (
          <div className="lg:col-span-8 bg-slate-950 border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-xs font-mono font-semibold text-slate-100 truncate">
                  beach-ball-predictor/{activeFile.path}
                </div>
                <div className="mt-0.5 text-xs text-slate-400">{activeFile.summary}</div>
              </div>
              <button
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-100 bg-slate-800 hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy File'}
              </button>
            </div>
            <pre className="p-4 max-h-[600px] overflow-auto text-[12px] font-mono leading-relaxed text-slate-200 code-scroll tabular-nums">
              <code>{activeFile.content}</code>
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
