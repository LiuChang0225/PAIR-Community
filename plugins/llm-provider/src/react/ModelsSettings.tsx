// Staged beside PAIR's overlaid native DSH ModelsSection, never a second form.
import {useMemo,useSyncExternalStore} from 'react';
import type {ReactNode} from 'react';
import {ModelsSection} from './ModelsSection.tsx';
import type {ModelsSectionProps} from './ModelsSection.tsx';
import type {ModelsSettingsState} from './store.ts';
import {en,zh} from './locales.ts';
import {useProviderIcons} from './pair-provider-icons.ts';

type BoundProps=Required<Pick<ModelsSectionProps,'operations'|'schema'>>;
export type ProviderModelsHost=BoundProps&{
  getSnapshot:()=>ModelsSettingsState;
  subscribe:(listener:()=>void)=>()=>void;
  load:()=>Promise<unknown>;
};

export {ModelsSection};
export function ProviderModelsSettings({host,language='zh',renderProviderCard}:{
  host:ProviderModelsHost;language?:'en'|'zh';
  renderProviderCard?:ModelsSectionProps['renderSlot'];
}):ReactNode {
  useProviderIcons();
  const controller=useMemo(()=>({
    store:{getSnapshot:host.getSnapshot},
    load:host.load,
  }) as NonNullable<ModelsSectionProps['controller']>,[host]);
  const useSnapshot=(select:(snapshot:ModelsSettingsState)=>ModelsSettingsState)=>
    useSyncExternalStore(host.subscribe,()=>select(host.getSnapshot()),()=>select(host.getSnapshot()));
  const copy=language==='zh'?zh:en;
  return <div data-pair-models-root="">
    <ModelsSection controller={controller} useSnapshot={useSnapshot}
      operations={host.operations} schema={host.schema} t={key=>copy[key]}
      renderSlot={renderProviderCard??(()=>null)} />
  </div>;
}
