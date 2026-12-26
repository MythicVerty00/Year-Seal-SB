import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  DEFAULT_MOD_BUILD_CONFIG,
  ModBuildConfig,
  downloadModProjectZip,
  generateModProject,
} from './modProject';
import { OverviewView } from './components/OverviewView';
import { PhysicsLabView } from './components/PhysicsLabView';
import { InspectorView } from './components/InspectorView';
import { ProjectFilesView } from './components/ProjectFilesView';

type TabId = 'overview' | 'physics' | 'inspector' | 'files';

const NAV_ITEMS: Array<{ id: TabId; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'physics', label: 'Physics Lab' },
  { id: 'inspector', label: 'Inspector' },
  { id: 'files', label: 'Project Files' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [buildConfig, setBuildConfig] = useState<ModBuildConfig>(DEFAULT_MOD_BUILD_CONFIG);
  const [downloading, setDownloading] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const projectFiles = useMemo(() => generateModProject(buildConfig), [buildConfig]);

  const handleDownloadZip = async () => {
    setDownloading(true);
    setExportNotice(null);
    try {
      const filename = await downloadModProjectZip(buildConfig);
      setExportNotice(`Downloaded ${filename} (${projectFiles.length} files).`);
    } catch (err) {
      setExportNotice(
        err instanceof Error ? `Export failed: ${err.message}` : 'Export failed.'
      );
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#f6f7f9] text-slate-900">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#overview"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('overview');
            }}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Beach Ball Predictor
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    active
                      ? 'text-slate-900 border-teal-600'
                      : 'text-slate-600 border-transparent hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <button
            onClick={handleDownloadZip}
            disabled={downloading}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {downloading ? 'Exporting…' : 'Download ZIP'}
          </button>
        </div>

        {/* Compact mobile tab row */}
        <nav
          aria-label="Mobile navigation"
          className="md:hidden px-4 pb-2.5 flex items-center gap-1 overflow-x-auto"
        >
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8 md:py-10">
        {exportNotice && (
          <div
            role="status"
            className="mb-6 px-4 py-2.5 text-xs font-medium text-teal-900 bg-teal-50 border border-teal-200 rounded-lg flex items-center justify-between gap-4"
          >
            <span>{exportNotice}</span>
            <button
              onClick={() => setExportNotice(null)}
              className="text-teal-700 hover:text-teal-900 cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {activeTab === 'overview' && (
          <OverviewView
            buildConfig={buildConfig}
            fileCount={projectFiles.length}
            onChangeBuildConfig={setBuildConfig}
            onDownloadZip={handleDownloadZip}
            onNavigate={setActiveTab}
            downloading={downloading}
          />
        )}

        {activeTab === 'physics' && (
          <PhysicsLabView
            buildConfig={buildConfig}
            onChangeBuildConfig={setBuildConfig}
          />
        )}

        {activeTab === 'inspector' && <InspectorView />}

        {activeTab === 'files' && <ProjectFilesView files={projectFiles} />}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <span>
            Beach Ball Predictor · Standalone Fabric mod project · MIT License
          </span>
          <span className="font-mono tabular-nums">
            MC {buildConfig.minecraftRange} · Fabric Loader {buildConfig.loaderVersion} · Loom{' '}
            {buildConfig.loomVersion} · Java {buildConfig.javaVersion}
          </span>
        </div>
      </footer>
    </div>
  );
}
