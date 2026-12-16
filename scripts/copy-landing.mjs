// 造化移动端发布要求 dist/landing.html；源文件保持在项目根目录，由构建复制到产物。
import { copyFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const source = path.join(root, 'landing.html')
const target = path.join(root, 'dist', 'landing.html')

if (!existsSync(source)) {
  throw new Error('缺少 landing.html，无法生成移动端发布预览封面。')
}
copyFileSync(source, target)
console.log('[landing] 已复制 landing.html -> dist/landing.html')
