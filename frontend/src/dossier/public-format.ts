import { reportContent } from './content'
import type { Section } from './records'

// 公开出件的唯一格式约定：复核员的公开预览与归档员的独立 HTML 都走这里，
// 对正文和重点（strong/em）的判读不再各写一份。
// 内部复核材料、元素上的附加属性、以及无害但不在许可清单内的未知标签都不会进入公开出件。

/** 按公开口径清洗证据正文，返回可直接挂载的文档片段。 */
export function publicFragment(markup: string): DocumentFragment {
  return reportContent(markup, 'public')
}

/** 判断该正文按公开口径是否仍有可见文字（空白或只剩被剥离的标签时为否）。 */
export function hasPublicContent(markup: string): boolean {
  return Boolean(publicFragment(markup).textContent?.trim())
}

/** 公开出件允许收录的材料：已复核确认、限定公开副本、且按公开口径仍有可见正文。 */
export function publicSectionList(sections: readonly Section[]): Section[] {
  return sections.filter(
    section => section.decision === 'accepted'
      && section.audience === 'public'
      && hasPublicContent(section.body),
  )
}
