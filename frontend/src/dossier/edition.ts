import { publicFragment } from './public-format'
import { evidenceKinds, type Edition } from './records'

// 独立公开 HTML 的打包器：只负责文档骨架与章节排版，
// 正文与重点的判读统一交给 public-format，与公开预览同源。
export function publicEditionDocument(report: string, edition: Edition): string {
  const title = `公开报告 ${report} 第 ${edition.number} 版`
  const output = document.implementation.createHTMLDocument(title)
  output.documentElement.lang = 'zh-CN'
  const encoding = output.createElement('meta')
  encoding.setAttribute('charset', 'utf-8')
  output.head.prepend(encoding)
  if (!output.title) {
    output.head.append(output.createElement('title'))
    output.title = title
  }
  const heading = output.createElement('h1')
  heading.textContent = output.title
  output.body.append(heading)
  for (const item of edition.sections) {
    const section = output.createElement('section')
    const title = output.createElement('h2')
    title.textContent = `${evidenceKinds[item.kind].label} · ${item.title}`
    section.append(title, output.adoptNode(publicFragment(item.body)))
    output.body.append(section)
  }
  return '<!doctype html>\n' + output.documentElement.outerHTML
}
