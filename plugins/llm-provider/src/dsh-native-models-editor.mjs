// Extra native Models copy. Each row follows the same language order as DSH's
// pinned generated settings dictionaries. Never include raw provider errors.
export const copilotDiagnosticKeys=[
  'copilotSavedAccount','copilotSignedOut','copilotChecking','copilotAccountHint','copilotLogin','copilotRelogin','copilotCheckAccount',
  'copilotSigningIn','copilotWaiting','copilotDevicePage','copilotDeviceCode',
  'copilotLoginFailed','copilotLoginCancelled','copilotLoginUnconfirmed',
  'connectionBillingRequired','copilotQuotaHint','copilotAccessHint','copilotAuthHint','copilotRateHint','copilotUnknownHint','copilotSaveRouteFirst','copilotSaveModelsFirst',
];
export const copilotDiagnosticCopies=[
  ['Saved account record','Signed out','Reading account…','A saved account is local evidence only. Test a selected model to verify access.',
   'Sign in','Sign in again','Check account record','Starting sign-in…','Complete sign-in on GitHub…','Open official sign-in page','Device code',
   'Sign-in did not complete. Check connectivity and authorization, then retry.','Sign-in cancelled.','Authorization returned, but the local account record could not be confirmed.',
   'Provider returned HTTP 402 (payment or usage restriction)','Check Copilot usage or billing on GitHub; for an organization account, ask the administrator. This does not prove an overdue payment.',
   'Check the Copilot plan, organization policy and selected model access. The provider did not distinguish the cause.',
   'Sign in again, then test the selected model.','Wait and retry. A generic rate limit is not proof of exhausted credits.','No specific failure reason was supplied. The account balance is not confirmed.','Save changed Copilot account or connection settings before signing in or testing; actions use saved settings.','Save changes to model IDs before testing.'],
  ['本地账号记录已保存','未登录','读取中…','本地账号记录仅表示已保存授权；通过测试选定模型确认调用权限。','登录账号','重新登录','检查账号记录','正在发起登录…','请在 GitHub 完成登录…','打开官方登录页','设备码',
   '登录未完成，请核对网络和账号授权后重试。','已取消登录。','授权流程已返回，但尚未确认本地账号记录。',
   '提供商返回 HTTP 402（支付或用量限制）','请在 GitHub 核对 Copilot 用量和账单；组织账号请联系管理员。此提示不代表确认欠费。',
   '请检查 Copilot 套餐、组织策略和所选模型权限；服务端未明确区分具体原因。','请重新登录，再测试所选模型。','请稍后重试。一般限流不代表额度耗尽。','服务端未提供明确原因，无法确认账号额度或欠费情况。','Copilot 账号或连接配置有未保存的更改。请先保存，再登录或测试连接；操作只使用已保存配置。','模型 ID 有未保存的更改，请先保存，再测试所选模型。'],
  ['ローカル記録あり','未ログイン','読み込み中…','保存済みアカウントはローカル情報です。選択したモデルでアクセスを確認してください。','ログイン','再ログイン','アカウント記録を確認','ログインを開始中…','GitHub でログインを完了してください…','公式ログインページを開く','デバイスコード',
   'ログインが完了しませんでした。接続と認証を確認してください。','ログインをキャンセルしました。','認証後のローカル記録を確認できませんでした。',
   'プロバイダーから HTTP 402（支払いまたは使用制限）','GitHub で利用量と請求を確認してください。組織の場合は管理者に確認してください。未払いを断定するものではありません。',
   'Copilot プラン、組織のポリシー、モデルのアクセス権を確認してください。原因は特定できません。','再ログインしてモデルをテストしてください。','しばらく待って再試行してください。レート制限だけではクレジット不足を示しません。','詳細なエラー理由や残高は確認できませんでした。','変更した Copilot アカウントまたは接続設定を保存してからログインやテストを実行してください。','モデル ID の変更を保存してからテストしてください。'],
  ['Cuenta local guardada','Sin sesión','Leyendo cuenta…','La cuenta guardada solo acredita el registro local. Pruebe un modelo para verificar el acceso.','Iniciar sesión','Volver a iniciar sesión','Comprobar cuenta local','Iniciando sesión…','Complete el inicio de sesión en GitHub…','Abrir página oficial de acceso','Código de dispositivo',
   'No se completó el inicio de sesión. Compruebe la conexión y autorización.','Inicio de sesión cancelado.','La autorización terminó, pero no se pudo confirmar la cuenta local.',
   'El proveedor devolvió HTTP 402 (pago o límite de uso)','Compruebe uso y facturación de Copilot en GitHub. Para una organización, consulte al administrador. No confirma deuda.',
   'Compruebe el plan de Copilot, la política de organización y el acceso al modelo. La causa exacta no está confirmada.','Vuelva a iniciar sesión y pruebe el modelo.','Espere y vuelva a intentarlo. Un límite de frecuencia no demuestra que se hayan agotado los créditos.','No se facilitó una causa específica ni se confirmó el saldo.','Guarde los cambios de cuenta o conexión de Copilot antes de iniciar sesión o probar la conexión.','Guarde los cambios de ID de modelo antes de la prueba.'],
  ['Compte local enregistré','Déconnecté','Lecture du compte…','Le compte enregistré est une preuve locale uniquement. Testez un modèle pour vérifier l’accès.','Se connecter','Se reconnecter','Vérifier le compte local','Connexion en cours…','Terminez la connexion sur GitHub…','Ouvrir la page officielle de connexion','Code de l’appareil',
   'La connexion n’a pas abouti. Vérifiez le réseau et l’autorisation.','Connexion annulée.','L’autorisation est terminée, mais le compte local n’a pas pu être confirmé.',
   'Le fournisseur a renvoyé HTTP 402 (paiement ou limite d’utilisation)','Vérifiez l’utilisation et la facturation de Copilot sur GitHub. Pour une organisation, contactez l’administrateur. Cela ne confirme pas un impayé.',
   'Vérifiez le forfait Copilot, les règles de l’organisation et l’accès au modèle. La cause exacte n’est pas confirmée.','Reconnectez-vous, puis testez le modèle.','Attendez puis réessayez. Une limite de débit ne prouve pas que les crédits sont épuisés.','Aucune cause précise ni solde n’ont été confirmés.','Enregistrez les modifications du compte ou de la connexion Copilot avant de vous connecter ou de lancer le test.','Enregistrez les identifiants de modèle modifiés avant le test.'],
  ['Lokales Konto gespeichert','Abgemeldet','Konto wird gelesen…','Ein gespeichertes Konto ist nur ein lokaler Nachweis. Testen Sie ein Modell, um den Zugriff zu prüfen.','Anmelden','Erneut anmelden','Lokalen Kontostatus prüfen','Anmeldung wird gestartet…','Anmeldung auf GitHub abschließen…','Offizielle Anmeldeseite öffnen','Gerätecode',
   'Die Anmeldung wurde nicht abgeschlossen. Prüfen Sie Verbindung und Autorisierung.','Anmeldung abgebrochen.','Die Autorisierung ist beendet, aber das lokale Konto konnte nicht bestätigt werden.',
   'Anbieter meldet HTTP 402 (Zahlungs- oder Nutzungseinschränkung)','Prüfen Sie Nutzung und Abrechnung von Copilot auf GitHub. Bei Organisationen fragen Sie den Administrator. Dies bestätigt keinen Zahlungsrückstand.',
   'Prüfen Sie Copilot-Tarif, Organisationsrichtlinien und Modellzugriff. Die genaue Ursache ist nicht bestätigt.','Melden Sie sich erneut an und testen Sie das Modell.','Warten und erneut versuchen. Eine Ratenbegrenzung belegt keine aufgebrauchten Guthaben.','Keine konkrete Ursache oder Kontostand bestätigt.','Speichern Sie die geänderten Copilot-Konto- oder Verbindungseinstellungen vor der Anmeldung oder dem Test.','Speichern Sie geänderte Modell-IDs vor dem Test.'],
  ['Локальная запись сохранена','Вход не выполнен','Чтение записи…','Сохранённая учётная запись подтверждает только локальную запись. Проверьте доступ тестом модели.','Войти','Войти повторно','Проверить локальную запись','Запуск входа…','Завершите вход на GitHub…','Открыть официальную страницу входа','Код устройства',
   'Вход не завершён. Проверьте соединение и авторизацию.','Вход отменён.','Авторизация завершилась, но локальная запись не подтверждена.',
   'Поставщик вернул HTTP 402 (ограничение оплаты или использования)','Проверьте использование и оплату Copilot на GitHub. В организации обратитесь к администратору. Это не подтверждает задолженность.',
   'Проверьте план Copilot, политику организации и доступ к модели. Точная причина не установлена.','Войдите повторно и проверьте модель.','Подождите и повторите попытку. Ограничение частоты не означает исчерпание кредитов.','Конкретная причина и баланс не подтверждены.','Сохраните изменения учётной записи или соединения Copilot перед входом или проверкой.','Сохраните изменения идентификаторов моделей перед тестом.'],
  ['Conta local salva','Sessão encerrada','Lendo a conta…','A conta salva é somente um registro local. Teste um modelo para confirmar o acesso.','Entrar','Entrar novamente','Verificar conta local','Iniciando sessão…','Conclua o login no GitHub…','Abrir página oficial de login','Código do dispositivo',
   'O login não foi concluído. Verifique a conexão e a autorização.','Login cancelado.','A autorização foi concluída, mas o registro local não pôde ser confirmado.',
   'O provedor retornou HTTP 402 (pagamento ou restrição de uso)','Confira uso e faturamento do Copilot no GitHub. Para uma organização, consulte o administrador. Isso não confirma dívida.',
   'Confira o plano Copilot, a política da organização e o acesso ao modelo. A causa exata não foi confirmada.','Entre novamente e teste o modelo.','Aguarde e tente novamente. Limite de frequência não comprova créditos esgotados.','Não há motivo específico nem saldo confirmado.','Salve as alterações de conta ou conexão do Copilot antes de entrar ou testar.','Salve os IDs de modelo alterados antes de testar.'],
];

// Source overlay only: keep the pinned DSH editor, its settings operations,
// model list and styles. Add only the identity fields the Azure route needs.
export function composeDshModelsEditor(source, version) {
  if (version !== '0.2.3-alpha.4') throw new Error('PAIR_DSH_MODELS_VERSION_MISMATCH');
  function replace(before, after) {
    if (source.split(before).length !== 2) throw new Error('PAIR_DSH_MODELS_EDITOR_CHANGED');
    source = source.replace(before, () => after);
  }
  replace("  const protocolNeedsKeyHere = layout === 'pi-ai' && protocolNeedsKey(probeApi)",
    "  const pairAzure = layout === 'pi-ai' && props.provider === 'azure'\n  const pairAzureCli = pairAzure && (schema.getPath(draft, ['azureSso','authMode']) ?? schema.getPath(fallback, ['azureSso','authMode'])) === 'azure-cli'\n  const pairAzureRouteDirty = pairAzure && pathOps(settingsPath, committedOriginal, draft).some(op => ['azureSso','baseURL','models','api','apiKeyEnv','headers'].includes(op.path[settingsPath.length] ?? ''))\n  const pairCopilot = layout === 'pi-ai' && props.provider === 'github-copilot'\n  const pairCopilotOps = pairCopilot ? pathOps(settingsPath, committedOriginal, draft) : []\n  const pairCopilotRouteDirty = pairCopilotOps.some(op => ['githubCopilot','baseURL','api','apiKeyEnv','headers'].includes(op.path[settingsPath.length] ?? ''))\n  const pairModelIds = (value: unknown) => modelDrafts(value).map(row => row.id).sort()\n  const pairCopilotModelsDirty = pairCopilotOps.some(op => op.path[settingsPath.length] === 'models') && JSON.stringify(pairModelIds(schema.getPath(draft,['models']) ?? schema.getPath(namespace.base,[...settingsPath,'models']))) !== JSON.stringify(pairModelIds(schema.getPath(fallback,['models'])))\n  const protocolNeedsKeyHere = !pairAzure && layout === 'pi-ai' && protocolNeedsKey(probeApi)");
  replace('        {!keylessNativeAuth\n', `        {pairAzure && props.credentialOnly !== true && <label className={styles['field']}>
          <span className={styles['fieldLabel']}>认证方式</span>
          <select className={styles['input']} value={pairAzureCli?'azure-cli':'entra'} disabled={disabled}
            onChange={e=>setDraft(current=>schema.setPath(current,['azureSso','authMode'],e.target.value))}>
            <option value="entra">Microsoft Entra 公司账号</option>
            <option value="azure-cli">Azure CLI（本机已登录账号）</option>
          </select>
        </label>}
        {pairAzureCli && props.credentialOnly !== true && props.operations.accounts && <AzureCliAccountControl
          operations={props.operations.accounts} disabled={disabled}
          tenant={schema.getPath(draft,['azureSso','tenantId']) ?? schema.getPath(fallback,['azureSso','tenantId'])}
          selected={schema.getPath(draft,['azureSso','cliAccount']) ?? schema.getPath(fallback,['azureSso','cliAccount'])}
          saved={schema.getPath(fallback,['azureSso','authMode'])==='azure-cli'?schema.getPath(fallback,['azureSso','cliAccount']):undefined}
          savedTenant={schema.getPath(fallback,['azureSso','tenantId'])} revision={props.namespace.revision} t={t}
          onConfirm={account=>setDraft(current=>schema.setPath(schema.setPath(current,['azureSso','tenantId'],account.tenantId),['azureSso','cliAccount'],account))} />}
        {pairAzure && !pairAzureCli && props.credentialOnly !== true && ([
          ['tenantId', 'Microsoft Entra 租户 ID'],
          ['clientId', '应用（客户端）ID'],
        ] as const).map(([key, label]) => {
          const path = ['azureSso', key]
          const value = schema.getPath(draft, path) ?? schema.getPath(fallback, path)
          return <label key={key} className={styles['field']}>
            <span className={styles['fieldLabel']}>{label}</span>
            <input className={styles['input']} type="text" spellCheck={false} autoComplete="off"
              value={typeof value === 'string' ? value : ''} disabled={disabled}
              onChange={event => {
                const next = event.target.value
                setDraft(current => schema.setPath(current, path, next))
              }} />
          </label>
        })}
        {!pairAzure && !keylessNativeAuth
`);
  replace("const ownsIdentity = family === 'pi-ai' && props.declared === true",
    "const ownsIdentity = !pairAzure && family === 'pi-ai' && props.declared === true");
  replace("import { ApiKeyInput } from './ApiKeyInput.tsx'", "import { ApiKeyInput } from './ApiKeyInput.tsx'\nimport {ProviderAccountControl,AzureCliAccountControl,ProviderConnectionControl,CopilotAccountPanel} from './ProviderAccountControl.tsx'");
  replace('        {!pairAzure && !keylessNativeAuth', `        {props.provider === 'qwen-bailian' && props.credentialOnly !== true && <label className={styles['field']}>
          <span className={styles['fieldLabel']}>{t('pairSpeechRecognitionModel')}</span>
          <select className={styles['input']} value={String(schema.getPath(draft,['speechRecognitionModel']) ?? schema.getPath(fallback,['speechRecognitionModel']) ?? 'qwen3-asr-flash')}
            disabled={disabled} onChange={event=>setDraft(current=>schema.setPath(current,['speechRecognitionModel'],event.target.value))}>
            <option value="qwen3-asr-flash">qwen3-asr-flash</option>
          </select>
          <small>{t('pairSpeechRecognitionModelHelp')}</small>
        </label>}
        {(pairAzure || props.provider === 'github-copilot') && props.operations.accounts &&
          !pairAzureCli && (pairAzure
            ? <ProviderAccountControl provider="azure" operations={props.operations.accounts}
                disabled={disabled||pairAzureRouteDirty} revision={props.namespace.revision} t={props.t} />
            : <CopilotAccountPanel key={pairCopilotRouteDirty?'copilot-route-pending':'copilot-route-saved'}
                operations={props.operations.accounts} disabled={disabled}
                models={schema.getPath(fallback,['models'])} revision={props.namespace.revision} t={props.t}
                routeBlockedReason={pairCopilotRouteDirty?t('copilotSaveRouteFirst'):undefined}
                modelBlockedReason={pairCopilotModelsDirty&&!pairCopilotRouteDirty?t('copilotSaveModelsFirst'):undefined}
                credentialOnly={props.credentialOnly} />)}
        {pairAzureRouteDirty && <small role="status">Azure 配置有未保存的更改。请点击底部「{t('apply')}」后再登录或测试连接。</small>}
        {props.provider !== 'github-copilot' && props.credentialOnly !== true && props.operations.accounts && <ProviderConnectionControl
          key={pairAzureRouteDirty?'azure-pending':'saved'} provider={props.provider} operations={props.operations.accounts} disabled={disabled||pairAzureRouteDirty}
          models={schema.getPath(fallback,['models'])} revision={props.namespace.revision} t={props.t} />}
        {!pairAzure && !keylessNativeAuth`);
  return source;
}

export function composeDshModelsOperations(source, version) {
  if (version !== '0.2.3-alpha.4') throw new Error('PAIR_DSH_MODELS_VERSION_MISMATCH');
  const replace=(a,b)=>{
    if(source.split(a).length!==2)throw new Error('PAIR_DSH_MODELS_OPERATIONS_CHANGED');
    source=source.replace(a,()=>b);
  };
  replace("import type { Context as ClientContext }", "import {accountRemote} from './provider-account-wire.mjs'\nimport type {ProviderAccountOperations} from './ProviderAccountControl.tsx'\nimport type { Context as ClientContext }");
  replace('export interface ModelsOperations {','export interface ModelsOperations {\n  accounts?:ProviderAccountOperations');
  replace('  return {\n    storeCredential:', `  let mounted:Promise<ClientContext['remote']>|undefined
  async function connect(){
    mounted ??= (async()=>{
      const dispose = await ctx.remote.$mount(accountRemote)
      let remote:ClientContext['remote']|undefined
      const scope=ctx.inject(['remote.pairProviderAccounts'], scoped=>{remote=scoped.remote})
      try {
        await scope
        if(remote===undefined)throw Error('PAIR_ACCOUNT_REMOTE_UNAVAILABLE')
        return remote
      } catch(error) {
        await scope.dispose()
        await dispose()
        throw error
      }
    })().catch(error=>{mounted=undefined;throw error})
    return await mounted
  }
  const methods=accountRemote.methods
  return {
    accounts:{
      async status(provider,signal){
        const remote=await connect()
        signal.throwIfAborted()
        const result=await methods['pairProviderAccounts/status'].invoke(remote,{provider},signal)
        if(!result.ok)throw Error('PAIR_ACCOUNT_STATUS_UNAVAILABLE')
        return result.value
      },
      async checkConnection(provider,model,signal){
        const remote=await connect()
        signal.throwIfAborted()
        const result=await methods['pairProviderAccounts/checkConnection'].invoke(remote,{provider,model},signal)
        if(!result.ok)throw Error('PAIR_CONNECTION_TEST_UNAVAILABLE')
        return result.value
      },
      async azureCliStatus(provider,signal){
        const remote=await connect()
        signal.throwIfAborted()
        const result=await methods['pairProviderAccounts/azureCliStatus'].invoke(remote,{provider},signal)
        if(!result.ok)throw Error('PAIR_AZURE_CLI_STATUS_UNAVAILABLE')
        return result.value
      },
      async login(provider,signal){
        const remote=await connect()
        signal.throwIfAborted()
        return methods['pairProviderAccounts/login'].invoke(remote,{provider},signal)
      },
    },
    storeCredential:`);
  return source;
}


// Pin the three product defaults in the native list without modifying the
// underlying catalog, settings namespaces or saved provider profiles.
export function composeDshModelsSection(source, version) {
  if(version!=='0.2.3-alpha.4')throw Error('PAIR_DSH_MODELS_VERSION_MISMATCH');
  const replace=(before,after)=>{
    if(source.split(before).length!==2)throw Error('PAIR_DSH_MODELS_SECTION_CHANGED');
    source=source.replace(before,()=>after);
  };
  replace("  const snapshot = injected.useSnapshot(value => value)", `  const snapshot = injected.useSnapshot(value => value)
  const pairDefaultNames = new Map<string,string>([
    ['github-copilot', 'GitHub Copilot'],
    ['azure', 'Azure OpenAI'],
    ['qwen-bailian', 'Qwen AI'],
  ])
  const pairDefaultOrder = [...pairDefaultNames.keys()]
  const pairOrder = (provider: string) => pairDefaultNames.has(provider) ? pairDefaultOrder.indexOf(provider) : pairDefaultOrder.length`);
  replace("  const state = { ...snapshot, rows: snapshot.rows.map(row => row.entry.provider === 'deepseek-account'\n    ? { ...row, entry: { ...row.entry, displayName: t('deepSeekAccount') } } : row) }", `  const state = { ...snapshot, rows: snapshot.rows.map(row => {
    const displayName = pairDefaultNames.get(row.entry.provider) ?? (row.entry.provider === 'opencode-go' ? 'OpenCode Go' : undefined)
    return displayName === undefined ? row : { ...row, entry: { ...row.entry, displayName } }
  }) }`);
  replace('  const configured = state.rows.filter(row => row.configured)', `  const configured = state.rows.filter(row =>
    pairDefaultNames.has(row.entry.provider) || (row.entry.provider === 'opencode-go' && row.configured))
    .sort((a,b) => pairOrder(a.entry.provider) - pairOrder(b.entry.provider))`);
  replace('  const configurable = state.rows.filter(row => state.namespaces.has(row.entry.settingsNs))',
    "  const configurable = state.rows.filter(row => row.entry.provider === 'opencode-go' && state.namespaces.has(row.entry.settingsNs))");
  replace('    return namespace === undefined || row.configured ? [] : [{ row, namespace }]',
    "    return row.entry.provider !== 'opencode-go' || namespace === undefined || row.configured ? [] : [{ row, namespace }]");
  replace('  const customOffered = piAi !== undefined','  const customOffered: boolean = false');
  replace("{row.entry.declared === true\n                    ? <span className={styles['rowTag']}>",
    "{row.entry.declared === true && !pairDefaultNames.has(row.entry.provider)\n                    ? <span className={styles['rowTag']}>");
  replace('if (needsSetup(row, anyUsable) && !dismissedSetup.has(row.entry.provider)) {',
    'if (!pairDefaultNames.has(row.entry.provider) && needsSetup(row, anyUsable) && !dismissedSetup.has(row.entry.provider)) {');
  return source;
}

// Keep the original locales and layout, but don't advertise providers or
// credential modes that this PAIR catalog doesn't offer.
export function composeDshModelsLocales(source,version) {
  if(version!=='0.2.3-alpha.4')throw Error('PAIR_DSH_MODELS_VERSION_MISMATCH');
  const copies=[
    'Select a provider, then sign in or enter its API key as required.',
    '选择模型提供商，再按该平台的要求登录账号或填写 API 密钥。',
    'プロバイダーを選択し、必要に応じてログインするか API キーを入力してください。',
    'Seleccione un proveedor e inicie sesión o introduzca su clave API, según corresponda.',
    'Choisissez un fournisseur, puis connectez-vous ou saisissez sa clé API selon le cas.',
    'Wählen Sie einen Anbieter und melden Sie sich an oder geben Sie bei Bedarf den API-Schlüssel ein.',
    'Выберите поставщика и войдите в аккаунт или введите ключ API.',
    'Selecione um provedor e entre na sua conta ou insira a chave da API, conforme necessário.',
  ];
  for(const key of ['intro','addCatalogHint']){
    let index=0;
    const pattern=new RegExp(`^  ('?${key}'?): .*,$`,'gm');
    source=source.replace(pattern,(_line,name)=>{
      if(index>=copies.length)throw Error('PAIR_DSH_MODELS_LOCALES_CHANGED');
      return `  ${name}: ${JSON.stringify(copies[index++])},`;
    });
    if(index!==copies.length)throw Error('PAIR_DSH_MODELS_LOCALES_CHANGED');
  }
  const asr = [
    ['Speech recognition model','Used for microphone transcription, not conversation model selection.'],
    ['语音识别模型','用于麦克风语音转文字，不加入对话模型列表。'],
    ['音声認識モデル','マイク音声の文字起こし用。会話モデルの選択には使用しません。'],
    ['Modelo de reconocimiento de voz','Se usa para transcribir el micrófono, no para seleccionar el modelo de conversación.'],
    ['Modèle de reconnaissance vocale','Utilisé pour transcrire le microphone, pas pour choisir le modèle de conversation.'],
    ['Spracherkennungsmodell','Für die Mikrofontranskription, nicht für die Auswahl des Chatmodells.'],
    ['Модель распознавания речи','Для транскрипции микрофона, а не выбора модели разговора.'],
    ['Modelo de reconhecimento de voz','Usado para transcrever o microfone, não para escolher o modelo de conversa.'],
  ];
  let asrIndex=0;
  source=source.replace(/^  ('?intro'?): .*,$/gm,line=>{
    const row=asr[asrIndex++];if(!row)throw Error('PAIR_DSH_MODELS_ASR_LOCALES_CHANGED');
    return line+'\n  pairSpeechRecognitionModel: '+JSON.stringify(row[0])+',\n  pairSpeechRecognitionModelHelp: '+JSON.stringify(row[1])+',';
  });
  if(asrIndex!==asr.length)throw Error('PAIR_DSH_MODELS_ASR_LOCALES_CHANGED');
  // Add the same check copy keys to each of the existing eight dictionaries.
  const checkKeys=["connectionTitle", "connectionHint", "connectionEffectiveHint", "connectionModel", "connectionTest", "connectionTesting", "connectionCredential", "connectionConfigured", "connectionMissing", "connectionUnconfirmed", "connectionTransport", "connectionReachable", "connectionUnreachable", "connectionInference", "connectionVerified", "connectionFailed", "connectionNotTested", "connectionPassed", "connectionCredentialMissing", "connectionCredentialUnknown", "connectionModelUnavailable", "connectionUnauthorized", "connectionForbidden", "connectionAuthFailed", "connectionRate", "connectionQuota", "connectionTimeout", "connectionNetwork", "connectionServer", "connectionInvalid", "connectionIncomplete", "connectionCancelled", "connectionBusy", "connectionUnsupported", "connectionUnknown"];
  const checkCopies=[
  [
    "Model connection check",
    "Tests the saved configuration and selected model with one short message. May incur model usage; no conversation or files are sent.",
    "Enter an exact model ID from the current chat model picker. The server validates the effective catalog.",
    "Model to test",
    "Test connection",
    "Testing…",
    "Credentials",
    "Configured locally / account record",
    "Missing or signed out",
    "Unconfirmed",
    "Network",
    "Server responded",
    "Connection failed",
    "Inference",
    "Verified",
    "Failed",
    "Not tested",
    "Model responded successfully",
    "Credential or account missing",
    "Local credentials not confirmed",
    "Model or deployment unavailable; check ID and API address",
    "Authentication failed (401)",
    "Access denied (403); check permissions",
    "Authentication failed; key or permissions undetermined",
    "Rate limited",
    "Quota exhausted",
    "Connection or model response timed out",
    "Network connection failed",
    "Server error",
    "Invalid request or model configuration",
    "No complete text response",
    "Check cancelled",
    "A check is already running for this provider",
    "Bounded test unsupported",
    "Check incomplete; inspect configuration or network"
  ],
  [
    "模型连接检测",
    "仅检测已保存配置及选中模型，发送一条简短测试消息，可能产生模型用量；不发送对话或文件。",
    "输入当前聊天模型选择器中的精确模型 ID；服务端校验有效目录。",
    "待检测模型",
    "测试连接",
    "检测中…",
    "凭据",
    "本地已配置 / 有账号记录",
    "未配置或未登录",
    "未确认",
    "网络",
    "收到服务端响应",
    "连接未成功",
    "推理",
    "已验证",
    "失败",
    "未测试",
    "模型真实响应成功",
    "缺少凭据或登录账号",
    "未确认本地凭据",
    "模型或部署不可用，核对 ID 与 API 地址",
    "认证失败（401）",
    "访问被拒绝（403），检查权限",
    "认证失败，无法区分密钥或权限",
    "请求频率受限",
    "额度不足",
    "连接或模型响应超时",
    "网络连接失败",
    "服务端错误",
    "请求或模型配置不受支持",
    "模型未返回完整文本",
    "检测已取消",
    "该供应商已有检测在进行",
    "不支持有界检测",
    "检测未完成，核对配置或网络"
  ],
  [
    "モデル接続テスト",
    "保存済み設定に短いテストメッセージを送信します。使用量が発生する場合があります。会話やファイルは送信しません。",
    "チャットのモデル選択欄から正確なモデル ID を入力してください。",
    "テスト対象モデル",
    "接続をテスト",
    "テスト中…",
    "認証情報",
    "ローカル設定済み",
    "未設定または未ログイン",
    "未確認",
    "ネットワーク",
    "サーバー応答あり",
    "接続失敗",
    "推論",
    "確認済み",
    "失敗",
    "未テスト",
    "モデル応答成功",
    "認証情報なし",
    "認証情報未確認",
    "モデルまたはデプロイなし",
    "認証失敗 (401)",
    "アクセス拒否 (403)",
    "認証失敗",
    "レート制限",
    "クォータ不足",
    "タイムアウト",
    "ネットワークエラー",
    "サーバーエラー",
    "無効なリクエスト",
    "応答が不完全",
    "キャンセル済み",
    "テスト実行中",
    "制限付きテスト非対応",
    "テスト未完了"
  ],
  [
    "Prueba de conexión del modelo",
    "Prueba la configuración guardada con un mensaje breve. Puede consumir cuota; no se envían conversaciones ni archivos.",
    "Introduce el ID exacto del selector de modelos del chat.",
    "Modelo",
    "Probar conexión",
    "Probando…",
    "Credenciales",
    "Configuradas localmente",
    "No configuradas o sin sesión",
    "Sin confirmar",
    "Red",
    "Servidor respondió",
    "Conexión fallida",
    "Inferencia",
    "Verificada",
    "Fallida",
    "Sin probar",
    "El modelo respondió",
    "Faltan credenciales",
    "Credenciales no confirmadas",
    "Modelo o despliegue no disponible",
    "Autenticación fallida (401)",
    "Acceso denegado (403)",
    "Autenticación fallida",
    "Límite de tasa",
    "Cuota agotada",
    "Tiempo de espera agotado",
    "Error de red",
    "Error del servidor",
    "Solicitud no válida",
    "Respuesta incompleta",
    "Prueba cancelada",
    "Prueba en curso",
    "Prueba limitada no compatible",
    "Prueba incompleta"
  ],
  [
    "Test de connexion du modèle",
    "Teste la configuration enregistrée avec un court message. Peut consommer le quota ; aucune conversation ni aucun fichier envoyé.",
    "Saisissez l’ID exact dans le sélecteur de modèle du chat.",
    "Modèle à tester",
    "Tester la connexion",
    "Test en cours…",
    "Identifiants",
    "Configurés localement",
    "Absents ou déconnecté",
    "Non confirmé",
    "Réseau",
    "Serveur a répondu",
    "Connexion échouée",
    "Inférence",
    "Vérifiée",
    "Échec",
    "Non testée",
    "Le modèle a répondu",
    "Identifiants absents",
    "Identifiants non confirmés",
    "Modèle ou déploiement indisponible",
    "Authentification échouée (401)",
    "Accès refusé (403)",
    "Authentification échouée",
    "Limite de débit",
    "Quota épuisé",
    "Délai dépassé",
    "Erreur réseau",
    "Erreur serveur",
    "Requête invalide",
    "Réponse incomplète",
    "Test annulé",
    "Test en cours",
    "Test limité non pris en charge",
    "Test incomplet"
  ],
  [
    "Modellverbindung prüfen",
    "Prüft die gespeicherte Konfiguration mit einer kurzen Nachricht. Nutzung kann anfallen; keine Chats oder Dateien werden gesendet.",
    "Geben Sie die genaue Modell-ID aus der Chat-Modellauswahl ein.",
    "Testmodell",
    "Verbindung prüfen",
    "Prüfung läuft…",
    "Anmeldedaten",
    "Lokal eingerichtet",
    "Fehlen oder abgemeldet",
    "Unbestätigt",
    "Netzwerk",
    "Server antwortete",
    "Verbindung fehlgeschlagen",
    "Inferenz",
    "Verifiziert",
    "Fehlgeschlagen",
    "Nicht geprüft",
    "Modell hat geantwortet",
    "Anmeldedaten fehlen",
    "Anmeldedaten unbestätigt",
    "Modell oder Deployment nicht verfügbar",
    "Authentifizierung fehlgeschlagen (401)",
    "Zugriff verweigert (403)",
    "Authentifizierung fehlgeschlagen",
    "Ratenlimit",
    "Kontingent erschöpft",
    "Zeitüberschreitung",
    "Netzwerkfehler",
    "Serverfehler",
    "Ungültige Anfrage",
    "Unvollständige Antwort",
    "Test abgebrochen",
    "Test läuft bereits",
    "Begrenzter Test nicht unterstützt",
    "Test unvollständig"
  ],
  [
    "Проверка подключения модели",
    "Проверяет сохранённые настройки коротким сообщением. Возможен расход квоты; чаты и файлы не отправляются.",
    "Введите точный ID модели из списка моделей чата.",
    "Модель",
    "Проверить подключение",
    "Проверка…",
    "Учётные данные",
    "Настроены локально",
    "Отсутствуют или выход выполнен",
    "Не подтверждено",
    "Сеть",
    "Сервер ответил",
    "Нет соединения",
    "Инференс",
    "Проверено",
    "Ошибка",
    "Не проверено",
    "Модель ответила",
    "Нет учётных данных",
    "Учётные данные не подтверждены",
    "Модель или развёртывание недоступны",
    "Ошибка аутентификации (401)",
    "Доступ запрещён (403)",
    "Ошибка аутентификации",
    "Лимит частоты",
    "Квота исчерпана",
    "Тайм-аут",
    "Ошибка сети",
    "Ошибка сервера",
    "Неверный запрос",
    "Неполный ответ",
    "Проверка отменена",
    "Проверка выполняется",
    "Ограниченная проверка не поддерживается",
    "Проверка не завершена"
  ],
  [
    "Teste de conexão do modelo",
    "Testa a configuração salva com uma mensagem curta. Pode consumir quota; não envia conversas nem arquivos.",
    "Digite o ID exato no seletor de modelos do chat.",
    "Modelo a testar",
    "Testar conexão",
    "Testando…",
    "Credenciais",
    "Configuradas localmente",
    "Ausentes ou desconectado",
    "Não confirmado",
    "Rede",
    "Servidor respondeu",
    "Falha de conexão",
    "Inferência",
    "Verificada",
    "Falhou",
    "Não testada",
    "O modelo respondeu",
    "Credenciais ausentes",
    "Credenciais não confirmadas",
    "Modelo ou implantação indisponível",
    "Falha de autenticação (401)",
    "Acesso negado (403)",
    "Falha de autenticação",
    "Limite de frequência",
    "Quota esgotada",
    "Tempo limite excedido",
    "Erro de rede",
    "Erro do servidor",
    "Solicitação inválida",
    "Resposta incompleta",
    "Teste cancelado",
    "Teste em andamento",
    "Teste limitado não suportado",
    "Teste incompleto"
  ]
];
  for(const [index,lang] of ['en','zh','ja','es','fr','de','ru','pt'].entries()){
    const pattern=new RegExp(`^export const ${lang}[^\\n]*= \\{$`,'m');
    if(!pattern.test(source))throw Error('PAIR_DSH_MODELS_LOCALES_CHANGED');
    const keys=[...checkKeys,...copilotDiagnosticKeys],copy=[...checkCopies[index],...copilotDiagnosticCopies[index]];
    if(keys.length!==copy.length)throw Error('PAIR_DSH_MODELS_DIAGNOSTIC_LOCALES_CHANGED');
    source=source.replace(pattern,line=>line+'\n'+keys.map((key,i)=>`  ${key}: ${JSON.stringify(copy[i])},`).join('\n'));
  }
  return source;
}

// Second-phase composition for the pinned V4 canonical source. Keep the old
// Models composer byte-identical so the V4 source-lock still verifies RC2.
export function composeDshAzureSetupOperations(source) {
  const replace=(before,after)=>{
    if(source.split(before).length!==2)throw Error('PAIR_DSH_AZURE_SETUP_OPERATIONS_CHANGED');
    source=source.replace(before,()=>after);
  };
  replace("import {accountRemote} from './provider-account-wire.mjs'","import {accountRemote} from './provider-account-wire.mjs'\nimport type {AzureSetupOperations} from './AzureSetupControl.tsx'");
  replace("  accounts?:ProviderAccountOperations","  accounts?:ProviderAccountOperations\n  azureSetup?:AzureSetupOperations");
  replace("  const methods=accountRemote.methods\n  return {", `  const methods=accountRemote.methods
  function setupValue<T>(reply:{ok:true;value:T}|{ok:false;error:unknown}):T {
    if(reply.ok)return reply.value
    const raw=reply.error&&typeof reply.error==='object'&&'message' in reply.error?reply.error.message:undefined
    throw Error(typeof raw==='string'&&/^PAIR_AZURE_(?:SETUP|ARM)_[A-Z_]{1,64}$/.test(raw)?raw:'PAIR_AZURE_SETUP_UNAVAILABLE')
  }
  return {
    azureSetup:{
      async azureSetupProbe(input,signal){const remote=await connect();signal.throwIfAborted();return setupValue(await methods['pairProviderAccounts/azureSetupProbe'].invoke(remote,{setupInput:input},signal))},
      async azureSetupLogin(input,signal){const remote=await connect();signal.throwIfAborted();return methods['pairProviderAccounts/azureSetupLogin'].invoke(remote,{setupInput:input},signal)},
      async azureSetupConfirm(session,account,signal){const remote=await connect();signal.throwIfAborted();return setupValue(await methods['pairProviderAccounts/azureSetupConfirm'].invoke(remote,{setupSession:session,setupAccount:account},signal))},
      async azureSetupResources(binding,subscriptionId,signal){const remote=await connect();signal.throwIfAborted();return setupValue(await methods['pairProviderAccounts/azureSetupResources'].invoke(remote,{setupBinding:binding,setupSubscription:subscriptionId},signal))},
      async azureSetupDeployments(binding,subscriptionId,endpoint,signal){const remote=await connect();signal.throwIfAborted();return setupValue(await methods['pairProviderAccounts/azureSetupDeployments'].invoke(remote,{setupBinding:binding,setupSubscription:subscriptionId,setupEndpoint:endpoint},signal))},
      async azureSetupStage(binding,subscriptionId,endpoint,signal){const remote=await connect();signal.throwIfAborted();return setupValue(await methods['pairProviderAccounts/azureSetupStage'].invoke(remote,{setupBinding:binding,...subscriptionId===undefined?{}:{setupSubscription:subscriptionId},setupEndpoint:endpoint},signal))},
      async azureSetupCommit(ticket,expectedRevision,models,signal){const remote=await connect();signal.throwIfAborted();return setupValue(await methods['pairProviderAccounts/azureSetupCommit'].invoke(remote,{setupTicket:ticket,setupRevision:expectedRevision,setupModels:models},signal))},
      async azureSetupCancel(handle,signal){const remote=await connect();signal.throwIfAborted();return setupValue(await methods['pairProviderAccounts/azureSetupCancel'].invoke(remote,{setupHandle:handle},signal))},
    },`);
  return source;
}
