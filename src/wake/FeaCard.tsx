import { fea, type Stage } from '../content'
import type { Shot } from './Lightbox'
import { LeadFigures } from './Figures'

/*
 * The Structure check stage (07): FEA read-outs in the card, the team's
 * plots beside it as one large figure and a strip of all four.
 * figures: 0 URES displacement · 1 von Mises · 2 probed values · 3 mesh details
 */

type Pop = (shots: Shot[], index: number) => (e: React.MouseEvent) => void

export default function FeaCard({ stage, verdict, popOut }: { stage: Stage; verdict: string; popOut: Pop }) {
  return (
    <div className="wk-stage__col">
      <article className={`wk-card wk-card--${stage.verdict}`}>
        <h2>{stage.title}</h2>
        <p className="wk-card__meta">
          <span className="wk-card__n">{stage.n}</span>
          <span className="wk-card__when">{stage.when}</span>
        </p>
        <p>{fea.intro}</p>

        <dl className="wk-fea__stats">
          {fea.stats.map((s) => (
            <div key={s.label} className={s.hot ? 'is-hot' : undefined}>
              <dt>{s.label}</dt>
              <dd>{s.value}<small>{s.unit}</small></dd>
              <span>{s.note}</span>
            </div>
          ))}
        </dl>

        <table className="wk-fea__mat">
          <caption>Von Mises against strength, by material</caption>
          <thead>
            <tr><th scope="col">Material</th><th scope="col">Peak</th><th scope="col">Strength</th><th scope="col">FOS</th></tr>
          </thead>
          <tbody>
            {fea.materials.map((m) => (
              <tr key={m.name}>
                <th scope="row">{m.name}<span>{m.where}</span></th>
                <td>{m.peak.toFixed(1)} MPa<span>{m.peakNote}</span></td>
                <td>{m.strength} MPa<span>{m.strengthNote}</span></td>
                <td className="wk-fea__fos">{(m.strength / m.peak).toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <p className="wk-card__call">
          <b>{verdict}</b>
          {fea.call}
        </p>

        <details className="wk-fea__more">
          <summary>Mesh, and the May 18 study</summary>
          <dl className="wk-fea__mesh">
            {fea.mesh.map(([k, v]) => (
              <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
            ))}
          </dl>
          <p className="wk-fea__earlier">{fea.earlier}</p>
        </details>
      </article>
      <LeadFigures figures={stage.figures} popOut={popOut} className="wk-fea__lead" />
    </div>
  )
}
