// These are identity expectations, not login credentials. The host owns OAuth.
import styles from './ModelsSection.module.css'

export function CopilotEnterpriseFields({ read, update, disabled }: {
  read: (key: 'host' | 'login') => unknown
  update: (key: 'host' | 'login', value: string) => void
  disabled: boolean
}) {
  return <>{([['host', 'GitHub 企业主机（例如 github.com）'], ['login', '预期 GitHub 企业账号用户名']] as const)
    .map(([key, title]) => {
      const value = read(key)
      return <label key={key} className={styles['field']}>
        <span className={styles['fieldLabel']}>{title}</span>
        <input type="text" spellCheck={false} autoComplete="off" className={styles['input']} value={typeof value === 'string' ? value : ''}
          disabled={disabled} onChange={event => update(key, event.currentTarget.value)} />
      </label>
    })}</>
}
