export interface ModBuildConfig {
  modVersion: string;
  minecraftVersion: string;
  minecraftRange: string;
  loaderVersion: string;
  fabricApiVersion: string;
  loomVersion: string;
  gradleVersion: string;
  javaVersion: number;
  defaultMarkerColor: string;
  defaultMarkerRadius: number;
  defaultMarkerOpacity: number;
  defaultArcColor: string;
  defaultArcOpacity: number;
}

export interface ModFileEntry {
  path: string;
  language: 'java' | 'gradle' | 'properties' | 'json' | 'markdown' | 'text';
  category: 'Build & Metadata' | 'Core & Config' | 'Detection & Inspector' | 'Tracking & Physics' | 'Rendering & UI' | 'Tests & Docs';
  summary: string;
  content: string;
}

export const VERSION_PRESETS: Array<{
  id: string;
  label: string;
  note: string;
  config: Pick<
    ModBuildConfig,
    'minecraftVersion' | 'minecraftRange' | 'loaderVersion' | 'fabricApiVersion' | 'loomVersion' | 'gradleVersion' | 'javaVersion'
  >;
}> = [
  {
    id: '26.2',
    label: 'Fabric 26.2+',
    note: 'Default target · Unobfuscated · Java 25 · Loom 1.17',
    config: {
      minecraftVersion: '26.2',
      minecraftRange: '>=26.2',
      loaderVersion: '0.19.3',
      fabricApiVersion: '0.152.2+26.2',
      loomVersion: '1.17.16',
      gradleVersion: '9.5.1',
      javaVersion: 25,
    },
  },
  {
    id: '26.2-exact',
    label: '26.2 Only (~26.2)',
    note: 'Pin to 26.2.x minor patches · Java 25',
    config: {
      minecraftVersion: '26.2',
      minecraftRange: '~26.2',
      loaderVersion: '0.19.3',
      fabricApiVersion: '0.152.2+26.2',
      loomVersion: '1.17.16',
      gradleVersion: '9.5.1',
      javaVersion: 25,
    },
  },
];

export const DEFAULT_MOD_BUILD_CONFIG: ModBuildConfig = {
  modVersion: '0.1.0',
  minecraftVersion: '26.2',
  minecraftRange: '>=26.2',
  loaderVersion: '0.19.3',
  fabricApiVersion: '0.152.2+26.2',
  loomVersion: '1.17.16',
  gradleVersion: '9.5.1',
  javaVersion: 25,
  defaultMarkerColor: '#0D9488',
  defaultMarkerRadius: 1.0,
  defaultMarkerOpacity: 0.85,
  defaultArcColor: '#38BDF8',
  defaultArcOpacity: 0.7,
};
