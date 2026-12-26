import JSZip from 'jszip';
import { buildGradleAndMetaFiles } from './buildFiles';
import { buildCoreJavaFiles } from './javaCore';
import { buildDetectionJavaFiles } from './javaDetection';
import { buildPhysicsJavaFiles } from './javaPhysics';
import { buildRenderAndUiJavaFiles } from './javaRenderUi';
import { ModBuildConfig, ModFileEntry } from './types';

export * from './types';

export function generateModProject(config: ModBuildConfig): ModFileEntry[] {
  return [
    ...buildGradleAndMetaFiles(config),
    ...buildCoreJavaFiles(config),
    ...buildDetectionJavaFiles(),
    ...buildPhysicsJavaFiles(),
    ...buildRenderAndUiJavaFiles(),
  ];
}

export async function downloadModProjectZip(config: ModBuildConfig): Promise<string> {
  const files = generateModProject(config);
  const zip = new JSZip();
  const root = zip.folder('beach-ball-predictor');
  if (!root) {
    throw new Error('Failed to initialize ZIP archive.');
  }

  for (const file of files) {
    root.file(file.path, file.content);
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const filename = `beach-ball-predictor-${config.minecraftVersion}-v${config.modVersion}.zip`;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
