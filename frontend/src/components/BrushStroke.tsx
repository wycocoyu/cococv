/**
 * 粗笔刷：取自 NewJeans「Right Now」海报的手绘笔触。
 *
 * 关键是不光滑。参考图里的笔触带飞白和毛边，是马克笔/蜡笔在纸上拖出来的。
 * 这里用 SVG feTurbulence + feDisplacementMap 把边缘撕开，
 * 而不是画一条干净的矢量曲线——后者会立刻变成「AI 感的装饰线条」。
 *
 * 只在草稿皮肤下显示（由 .draft-only 控制），其它皮肤不出现。
 */

/** 撕边滤镜定义。挂在页面里一次，笔触用 url(#draft-rough) 引用。 */
export function BrushFilter() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true" focusable="false">
      <defs>
        <filter id="draft-rough" x="-15%" y="-40%" width="130%" height="180%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.035 0.85"
            numOctaves="3"
            seed="7"
            result="noise"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="noise"
            scale="11"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
    </svg>
  )
}

/**
 * 一道涂鸦笔触。颜色跟随 currentColor，方便按皮肤着色。
 * 三条粗细不同的轨迹叠在一起，才有参考图里那种反复涂抹的密度。
 */
export function BrushStroke({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 420 130"
      preserveAspectRatio="none"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <g filter="url(#draft-rough)" fill="none" stroke="currentColor" strokeLinecap="round">
        <path d="M10 78 C 70 12, 128 118, 190 60 S 310 20, 410 56" strokeWidth="30" />
        <path d="M24 96 C 92 40, 150 112, 214 74 S 330 44, 402 84" strokeWidth="18" opacity="0.9" />
        <path d="M40 52 C 104 8, 162 92, 226 44 S 322 12, 392 40" strokeWidth="13" opacity="0.85" />
      </g>
    </svg>
  )
}
