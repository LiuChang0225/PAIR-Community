/** `pair-brand` namespace dictionaries. */

/** Simplified Chinese product copy (the key-set source of truth). */
export const zh = {
  'sidebar.name': 'PAIR',
  'sidebar.unit': '智能工作台',
  'hero.prompt': '今天从哪里开始？',
  'hero.actions': '常用任务',
  'hero.hint': '告诉 PAIR 你想完成什么，输入 / 调用指令，@ 引用文件或对话',
  'hero.skills': '浏览技能',
  'hero.knowledge': '查阅知识库',
  'hero.meetings': '记录会议',
  'hero.aria': 'PAIR 研发 AI 搭档',
  'design.title': '界面设计',
  'design.description': '选择已启用的设计。深浅色仍由外观设置决定。',
  'design.availability': '设计可用性',
  'design.unavailable': '所选设计不可用，当前使用 PAIR。',
  'design.reset': '使用 PAIR',
  'design.error': '无法切换设计，请重试。',
} as const

/** English dictionary, key-identical to the Chinese source of truth. */
export const en: Record<PairBrandKey, string> = {
  'sidebar.name': 'PAIR',
  'sidebar.unit': 'Agent workspace',
  'hero.prompt': 'Where shall we start?',
  'hero.actions': 'Quick actions',
  'hero.hint': 'Describe a task, type / for commands or @ to reference files and chats',
  'hero.skills': 'Explore skills',
  'hero.knowledge': 'Knowledge',
  'hero.meetings': 'Meetings',
  'hero.aria': 'PAIR engineering AI teammate',
  'design.title': 'Design',
  'design.description': 'Choose an enabled design. Color mode follows Appearance.',
  'design.availability': 'Design availability',
  'design.unavailable': 'Selected design unavailable. Using PAIR.',
  'design.reset': 'Use PAIR',
  'design.error': 'Could not change design. Try again.',
}

/** Key domain of the `pair-brand` namespace. */
export type PairBrandKey = keyof typeof zh
