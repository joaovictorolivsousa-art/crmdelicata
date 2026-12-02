import { brl } from './finance'
import { fmtDate } from './format'
import { budgetTotal, type Budget } from './clinical'

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const MIN_ROWS = 8 // o modelo da clínica tem 8 linhas na tabela

const CSS = `
@page{size:A4;margin:0}
*{box-sizing:border-box}
html,body{margin:0;background:#fff}
body{-webkit-print-color-adjust:exact;print-color-adjust:exact;font-family:'Cormorant Garamond','EB Garamond','Libre Caslon Text','Iowan Old Style','Palatino Linotype',Georgia,serif;color:#4e0e3e}
.page{width:210mm;min-height:297mm;margin:0 auto;display:flex;flex-direction:column;background:linear-gradient(#fefbfb,#fcf6f6 40%,#fcf6f6)}
.top,.bottom{display:block;width:100%;height:auto}
.top{-webkit-mask-image:linear-gradient(#000 92%,transparent);mask-image:linear-gradient(#000 92%,transparent)}
.bottom{-webkit-mask-image:linear-gradient(transparent,#000 10%);mask-image:linear-gradient(transparent,#000 10%);margin-top:auto}
.body{padding:0 9mm}
.who{display:flex;justify-content:space-between;align-items:flex-end;gap:10mm;margin:2mm 2mm 5mm;font-size:5.2mm}
.who .f{display:flex;align-items:flex-end;gap:2mm}
.who .f.paciente{flex:1}
.who .v{flex:1;border-bottom:.25mm solid #c9a3b8;min-height:6.5mm;padding:0 1.5mm 0.3mm;font-size:4.8mm}
.who .f.data .v{flex:none;min-width:30mm;text-align:center}
.who svg{width:7mm;height:7mm;margin-bottom:.4mm}
table{width:100%;border-collapse:separate;border-spacing:0;border:.25mm solid #cbb2bf;border-radius:4mm;overflow:hidden;table-layout:fixed}
th{background:#510e3d;color:#fff;font-weight:400;font-size:5mm;padding:3.3mm 2mm;border-left:.25mm solid #7d4a6c}
th:first-child,td:first-child{border-left:0}
td{height:8.6mm;border-top:.25mm solid #d8c3cf;border-left:.25mm solid #d8c3cf;padding:1mm 3mm;font-size:4.4mm;vertical-align:middle;overflow-wrap:anywhere}
tr{break-inside:avoid}
tbody tr:first-child td{border-top:0}
td.c{text-align:center}.r{text-align:right}
td small{color:#8a6a7e;font-size:3.4mm}
.disc{text-align:right;margin:3mm 3mm 0;font-size:4.2mm;color:#7d4a6c}
.tot{display:flex;justify-content:flex-end;margin:3mm 0 4mm}
.pill{display:flex;align-items:center;background:#f4dfe3;border-radius:5mm;padding:3.4mm 6mm;font-weight:700;font-size:7.4mm;gap:6mm}
.pill i{display:block;width:.35mm;height:10mm;background:#b3135f}
.sec{margin:0 3mm 4mm}
.sec h3{margin:0;font-weight:400;font-size:5.6mm}
.sec p{margin:2mm 0 0;min-height:8mm;border-bottom:.3mm solid #8f5d7f;font-size:4.6mm;color:#3a0b2f;padding-bottom:1mm;white-space:pre-wrap}
.note{margin:0 3mm 3mm;font-size:3.2mm;color:#8a6a7e}
@media screen{body{background:#e9e1e5}.page{box-shadow:0 2px 16px rgba(60,20,50,.25)}}
`

/** Abre o orçamento no modelo oficial da Delicata (A4) e chama a impressão / "Salvar como PDF". */
export function printBudget(b: Budget, nome: string) {
  const w = window.open('', '_blank')
  if (!w) return
  const total = budgetTotal(b)
  const parcelas = Math.max(1, Number(b.parcelas) || 1)
  const cond = [
    parcelas === 1 ? `À vista · ${brl(total)}` : `${parcelas}x de ${brl(total / parcelas)}`,
    b.forma_pagamento || null,
    parcelas > 1 && b.primeira_parcela ? `1ª parcela em ${fmtDate(b.primeira_parcela)}` : null,
  ].filter(Boolean).join(' · ')

  const rows = b.items.map((i) => `<tr><td>${esc(i.descricao)}${i.dente ? ` <small>(dente ${esc(i.dente)})</small>` : ''}</td><td class="c">${esc(String(i.qtd))}</td><td class="r">${brl(Number(i.valor))}</td><td class="r">${brl(Number(i.qtd) * Number(i.valor))}</td></tr>`)
  while (rows.length < MIN_ROWS) rows.push('<tr><td></td><td></td><td></td><td></td></tr>')

  const origin = location.origin
  w.document.write(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Orçamento - ${esc(nome)}</title><style>${CSS}</style>
<div class="page">
  <img class="top" src="${origin}/orcamento-topo.webp" alt="Delicata Odontologia — Orçamento">
  <div class="body">
    <div class="who">
      <div class="f paciente"><span>Paciente:</span><span class="v">${esc(nome)}</span></div>
      <div class="f data">
        <svg viewBox="0 0 24 24" fill="none" stroke="#b3135f" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M8 3v4M16 3v4M3.5 10h17"/><path d="M8 13.5h.01M12 13.5h.01M16 13.5h.01M8 17h.01M12 17h.01M16 17h.01" stroke-width="2.2"/></svg>
        <span>Data:</span><span class="v">${fmtDate(b.created_at.slice(0, 10))}</span>
      </div>
    </div>
    <table>
      <colgroup><col style="width:49.7%"><col style="width:15.3%"><col style="width:16.5%"><col style="width:18.5%"></colgroup>
      <thead><tr><th>Procedimento</th><th>Qtd.</th><th>Unit.</th><th>Subtotal</th></tr></thead>
      <tbody>${rows.join('')}</tbody>
    </table>
    ${Number(b.desconto) > 0 ? `<div class="disc">Desconto: − ${brl(Number(b.desconto))}</div>` : ''}
    <div class="tot"><div class="pill"><span>Total:</span><i></i><span>${brl(total)}</span></div></div>
    <div class="sec"><h3>Condições de pagamento:</h3><p>${esc(cond)}</p></div>
    <div class="sec"><h3>Observações:</h3><p>${esc(b.observacoes ?? '')}</p></div>
    <div class="note">Valores sujeitos a reavaliação clínica. Validade do orçamento: 30 dias.</div>
  </div>
  <img class="bottom" src="${origin}/orcamento-rodape.webp" alt="">
</div>
<script>addEventListener('load',()=>setTimeout(()=>print(),300))</script></html>`)
  w.document.close()
}
