/**
 * PDF 单页 Canvas 渲染分辨率计算
 * 决定画布后备位图分辨率（renderScale）；显示尺寸仍由 displayViewport（scale）决定，
 * 文本层与编辑层坐标全程基于 scale 换算的 CSS 像素，与本函数解耦。
 */

// 单页 Canvas 像素总预算：低于 iOS Safari 单画布 16.7M 硬限（超限整页白屏/OOM）
export const MAX_CANVAS_PIXELS = 12_000_000
const MIN_PIXEL_RATIO = 2
const MAX_PIXEL_RATIO = 3

export interface RenderScaleResult {
  renderScale: number
  pixelRatio: number
}

/**
 * 计算 PDF 单页渲染倍率
 *
 * @param scale 显示缩放倍率（决定 CSS 展示尺寸）
 * @param devicePixelRatio 真实设备像素比
 * @param baseWidth 页面在 scale=1 下的宽度（px）
 * @param baseHeight 页面在 scale=1 下的高度（px）
 */
export const computeRenderScale = (
  scale: number,
  devicePixelRatio: number,
  baseWidth: number,
  baseHeight: number,
): RenderScaleResult => {
  // 超采样倍率遵循真实 devicePixelRatio，保底 2x（缩小预览仍清晰）、封顶 3x（更高肉眼不可辨）
  const pixelRatio = Math.min(Math.max(devicePixelRatio || 1, MIN_PIXEL_RATIO), MAX_PIXEL_RATIO)
  const ideal = scale * pixelRatio

  // 高倍放大时按像素预算等比回退，防移动端白屏/OOM（PDF.js 视口尺寸随倍率线性增长）
  const maxByBudget = Math.sqrt(MAX_CANVAS_PIXELS / (baseWidth * baseHeight))
  return { renderScale: Math.min(ideal, maxByBudget), pixelRatio }
}
