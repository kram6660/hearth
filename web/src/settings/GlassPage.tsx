import { useEffect, useState, type ReactNode } from 'react'
import { FEELS, LOOKS, getTune, matchName, onTune, resetTune, setTune, type GlassTune } from '../styles/glassTune'
import { GlassRange } from './GlassControls'
import { Footnote, SectionHead, Toggle } from './parts'
import './glass-page.css'

/**
 * 设置 › 液态玻璃 (fork): GlassStudio's tuning, live on the home screen. Every
 * change applies at once to every glass surface and is kept on this device.
 */
export function GlassPage() {
  const [t, setT] = useState<GlassTune>(getTune)
  useEffect(() => onTune(setT), [])
  const look = matchName(t, LOOKS)
  const feel = matchName(t, FEELS)
  return (
    <div className="gl-page">
      <SectionHead title="材质预设" right={<button type="button" className="gl-reset" onClick={resetTune}>恢复默认</button>} />
      <div className="st-card gl-card">
        <div className="gl-chips">
          {LOOKS.map(([name, v]) => (
            <button key={name} type="button" className={look === name ? 'gl-chip on' : 'gl-chip'} onClick={() => setTune(v)}>{name}</button>
          ))}
        </div>
      </div>

      <SectionHead title="材质与清晰度" />
      <div className="st-card gl-card">
        <Slider label="玻璃材质" lo="清澈水晶" hi="柔和磨砂" min={0} max={100} value={t.material * 100} onChange={(v) => setTune({ material: v / 100 })} />
        <Slider label="背景模糊程度" lo="细节清晰" hi="柔和模糊" min={0} max={200} value={t.frost * 100} onChange={(v) => setTune({ frost: v / 100 })} />
        <Slider label="玻璃底色" lo="底色淡" hi="底色浓" min={0} max={200} value={t.opacity * 100} onChange={(v) => setTune({ opacity: v / 100 })} />
        <Slider label="背景原色保留" lo="标准渲染" hi="更接近原图" min={0} max={100} value={t.clarity * 100} onChange={(v) => setTune({ clarity: v / 100 })} />
        <Slider label="菜单与弹窗额外磨砂" lo="与卡片相同" hi="更朦胧" min={0} max={100} value={t.panelFrost * 100} onChange={(v) => setTune({ panelFrost: v / 100 })} />
      </div>

      <SectionHead title="光线与边缘" />
      <div className="st-card gl-card">
        <Choice label="反光" value={t.reflection} options={[['crystal', '晶莹'], ['soft', '柔和'], ['subtle', '微光']]} onChange={(v) => setTune({ reflection: v as GlassTune['reflection'] })} />
        <Slider label="边缘高光" lo="暗" hi="亮" min={0} max={200} value={t.shine * 100} onChange={(v) => setTune({ shine: v / 100 })} />
        <Slider label="玻璃厚度" lo="薄" hi="厚" min={0} max={200} value={t.thickness * 100} onChange={(v) => setTune({ thickness: v / 100 })} />
        <Slider label="光线折射" lo="接近原图" hi="弯曲明显" min={0} max={200} value={t.refraction * 100} onChange={(v) => setTune({ refraction: v / 100 })} />
        <Row label="指尖光泽"><Toggle on={t.glint} label="指尖光泽" onToggle={() => setTune({ glint: !t.glint })} /></Row>
        <Row label="环境光"><Toggle on={t.ambient} label="环境光" onToggle={() => setTune({ ambient: !t.ambient })} /></Row>
      </div>

      <SectionHead title="交互手感" />
      <div className="st-card gl-card">
        <div className="gl-chips">
          {FEELS.map(([name, v]) => (
            <button key={name} type="button" className={feel === name ? 'gl-chip on' : 'gl-chip'} onClick={() => setTune(v)}>{name}</button>
          ))}
        </div>
        <Slider label="按压弹性" lo="克制" hi="活泼" min={0} max={200} value={t.elasticity * 100} onChange={(v) => setTune({ elasticity: v / 100 })} />
        <Slider label="拖动拉伸幅度" lo="变化小" hi="拉伸明显" min={0} max={200} value={t.stretch * 100} onChange={(v) => setTune({ stretch: v / 100 })} />
        <Slider label="跟手速度" lo="缓慢跟随" hi="迅速跟随" min={35} max={200} value={t.follow * 100} onChange={(v) => setTune({ follow: v / 100 })} />
        <Slider label="回弹阻力" lo="弹动更多" hi="更快停稳" min={65} max={150} value={t.damping * 100} onChange={(v) => setTune({ damping: v / 100 })} />
        <Slider label="回弹时间" lo="快速回正" hi="缓慢回正" min={35} max={200} value={t.release * 100} onChange={(v) => setTune({ release: v / 100 })} />
        <Choice label="文字与图标跟随" value={t.contentMotion} options={[['auto', '自动'], ['follow', '跟随'], ['subtle', '轻微'], ['fixed', '固定']]} onChange={(v) => setTune({ contentMotion: v as GlassTune['contentMotion'] })} />
      </div>

      <SectionHead title="渲染" />
      <div className="st-card gl-card">
        <Choice label="画质" value={t.quality} options={[['high', '高（全分辨率）'], ['auto', '自动'], ['standard', '标准']]} onChange={(v) => setTune({ quality: v as GlassTune['quality'] })} />
      </div>
      <Footnote>改动立即作用在主屏的所有玻璃上，只保存在这台设备。壁纸不允许读取像素时（例如跨域随机图），玻璃改用浏览器原生实时磨砂，折射与原色保留不生效。</Footnote>
    </div>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="gl-row">
      <span className="gl-lb">{label}</span>
      {children}
    </div>
  )
}

function Slider({ label, lo, hi, min, max, value, onChange }: { label: string; lo: string; hi: string; min: number; max: number; value: number; onChange: (v: number) => void }) {
  return (
    <div className="gl-sl">
      <span className="gl-top">
        <span className="gl-lb">{label}</span>
        <span className="gl-v">{Math.round(value)}</span>
      </span>
      <GlassRange min={min} max={max} value={Math.round(value)} label={label} onChange={onChange} />
      <span className="gl-ends"><span>{lo}</span><span>{hi}</span></span>
    </div>
  )
}

function Choice({ label, value, options, onChange }: { label: string; value: string; options: Array<[string, string]>; onChange: (v: string) => void }) {
  return (
    <div className="gl-row">
      <span className="gl-lb">{label}</span>
      <span className="gl-seg" role="radiogroup" aria-label={label}>
        {options.map(([v, name]) => (
          <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{name}</button>
        ))}
      </span>
    </div>
  )
}
