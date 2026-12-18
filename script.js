// ---------------------------------
// Globalni state
// ---------------------------------
let activeTab = "ratu"; // "ratu" (smanji ratu) ili "rok" (skrati rok)
let activeScheduleView = "table";
let lastResultRatu = null;
let lastResultRok = null;
let allocationCurrent = 0;
let chartMetric = "remaining";
let chartMonth = null;
let chartSeries = [];
let chartBounds = null;

// -----------------------
// Helper format funkcije
// -----------------------
function formatCurrency(n){
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString("hr-HR", {
    style:"currency",
    currency:"EUR",
    minimumFractionDigits:2,
    maximumFractionDigits:2
  });
}

function humanDuration(months){
  const y = Math.floor(months/12);
  const m = months % 12;
  if(y === 0) return `${m} mj.`;
  return m === 0 ? `${y} god.` : `${y} god. ${m} mj.`;
}

// Izračun otplate
const MAX_LOAN_MONTHS = 10000;
const MAX_AMOUNT = Number.MAX_SAFE_INTEGER / 100;
const HALF_CENT = 0.005;

function isValidAmount(value){
  return Number.isFinite(value) && value >= 0 && value <= MAX_AMOUNT;
}

function annuityPayment(balance, r, n){
  if(r === 0) return balance / n;
  // Negativan eksponent izbjegava prelijevanje, a expm1 gubitak preciznosti pri malim kamatama.
  return balance * (r / -Math.expm1(-n * Math.log1p(r)));
}

function generateSchedule(P, annualRate, years, loanType, allocation, reducePayment){
  const N = Math.round(years * 12);
  if(!isValidAmount(P) || P <= 0 || !isValidAmount(allocation) ||
     !Number.isFinite(annualRate) || annualRate < 0 ||
     !Number.isSafeInteger(N) || N < 1 || N > MAX_LOAN_MONTHS ||
     !["anuitet", "glavnica"].includes(loanType)){
    return null;
  }

  const r = annualRate / 1200;
  const logGrowth = Math.log1p(r);
  const isAnnuity = loanType === "anuitet";
  const rows = [];
  let remaining = P;
  let savings = 0;
  let totalInterest = 0;
  let totalLump = 0;
  let scheduledAmount = isAnnuity ? annuityPayment(P, r, N) : P / N;
  let extraPrincipal = 0;

  for(let month = 1; month <= N && remaining > 0; month++){
    const interest = remaining * r;
    // Dio anuiteta za glavnicu računa se izravno umjesto oduzimanjem kamate
    // od anuiteta, koje pri vrlo visokim kamatama gubi značajne znamenke.
    const scheduledPrincipal = isAnnuity
      ? scheduledAmount * Math.exp(-(N - month + 1) * logGrowth) + extraPrincipal
      : scheduledAmount;
    let principalPay = Math.min(scheduledPrincipal, remaining);

    // Zadnja ugovorena rata zatvara preostalu glavnicu. Iznose manje od pola
    // centa podmirujemo u tekućoj rati kako ne bi nastali mjeseci od 0,00 €.
    if(month === N || remaining - principalPay < HALF_CENT){
      principalPay = remaining;
    }

    const payment = principalPay + interest;
    savings += Math.max(allocation - payment, 0);
    remaining -= principalPay;

    let lump = 0;
    if(month % 12 === 0 && remaining > 0){
      lump = Math.min(savings, remaining);
      remaining -= lump;
      savings -= lump;
      totalLump += lump;
    }

    // Ostatak nakon prijevremene uplate manji od pola centa je zaokružen na nulu.
    if(remaining < HALF_CENT) remaining = 0;
    totalInterest += interest;

    if(!isValidAmount(payment) || !isValidAmount(savings) ||
       !isValidAmount(remaining) || !isValidAmount(P + totalInterest)){
      return null;
    }

    rows.push({
      month,
      payment,
      interest,
      principal: principalPay,
      lump,
      savings,
      remaining
    });

    if(remaining > 0){
      if(reducePayment && lump > 0){
        // Nakon prijevremene uplate izračunaj novu ratu za preostali ugovoreni rok.
        scheduledAmount = isAnnuity
          ? annuityPayment(remaining, r, N - month)
          : remaining / (N - month);
      } else if(!reducePayment && isAnnuity){
        // Pri istom anuitetu, prijevremene uplate povećavaju budući dio za glavnicu.
        extraPrincipal = Math.min(remaining, extraPrincipal + r * (extraPrincipal + lump));
      }
    }
  }

  return { rows, totalInterest, totalLump, monthsToFinish: rows.length, plannedMonths: N, loanType, initialPrincipal: P };
}

function generateScheduleReducePayment(P, annualRate, years, loanType, allocation){
  return generateSchedule(P, annualRate, years, loanType, allocation, true);
}

function generateScheduleShortenTerm(P, annualRate, years, loanType, allocation){
  return generateSchedule(P, annualRate, years, loanType, allocation, false);
}

// -----------------------
// Render sažetka
// -----------------------
function renderComparison(){
  const buttons = document.querySelectorAll("#tabs .strategy-button");
  buttons.forEach(button => {
    const result = button.dataset.tab === "ratu" ? lastResultRatu : lastResultRok;
    const selected = button.dataset.tab === activeTab;
    const meter = button.querySelector(".strategy-meter");

    button.disabled = !result;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-pressed", selected);
    button.querySelector(".strategy-amount").textContent = result ? formatCurrency(result.totalInterest) : "—";
    button.querySelector(".strategy-duration").textContent = result ? humanDuration(result.monthsToFinish) : "—";
    button.querySelector(".strategy-months").textContent = result
      ? `${result.monthsToFinish} od ${result.plannedMonths} mj.`
      : "—";
    meter.max = result ? result.plannedMonths : 1;
    meter.value = result ? result.monthsToFinish : 0;
  });

  const note = document.getElementById("comparisonNote");
  note.hidden = !lastResultRatu || !lastResultRok;
  if(note.hidden) return;

  const interestDifference = lastResultRatu.totalInterest - lastResultRok.totalInterest;
  const durationDifference = lastResultRatu.monthsToFinish - lastResultRok.monthsToFinish;
  const cheaper = interestDifference > 0 ? "Skrati rok" : "Smanji ratu";
  const faster = durationDifference > 0 ? "Skrati rok" : "Smanji ratu";

  const interestText = Math.abs(interestDifference) < HALF_CENT
    ? "Obje strategije imaju jednak trošak kamata."
    : `Strategija „${cheaper}” štedi ${formatCurrency(Math.abs(interestDifference))} na kamatama.`;
  const durationText = durationDifference === 0
    ? "Trajanje otplate jednako je u obje strategije."
    : `Strategija „${faster}” završava otplatu ${Math.abs(durationDifference)} mj. ranije.`;

  note.textContent = `${interestText} ${durationText}`;
}

function renderSummary(result, allocation, mode){
  const box = document.getElementById("summaryBox");

  if(!result || !result.rows || result.rows.length === 0){
    box.innerHTML = `<div class="empty-state">
      Unesi podatke o kreditu i izračunaj otplatu.
    </div>`;
    return;
  }

  const firstPayment = result.rows[0].payment;
  const warningNeeded = result.rows.some(r => r.payment - allocation >= HALF_CENT);

  const totalLump = result.totalLump;

  const lastRow = result.rows[result.rows.length-1];
  const endSavings = lastRow.savings;

  const warnHtml = warningNeeded
    ? `<div class="warning">
        U najmanje jednom mjesecu redovna rata premašuje planirani budžet.
        Simulacija pretpostavlja da razliku pokrivaš drugim sredstvima.
        U tim se mjesecima štednja ne povećava.
      </div>`
    : "";

  const isAnnuity = result.loanType === "anuitet";
  const modelDescriptions = {
    ratu: isAnnuity
      ? "Nakon prijevremene uplate anuitet se ponovno izračunava za preostali ugovoreni rok."
      : "Nakon prijevremene uplate mjesečni dio glavnice ponovno se izračunava za preostali ugovoreni rok.",
    rok: isAnnuity
      ? "Iznos anuiteta ostaje isti do zadnje rate pa prijevremene uplate mogu skratiti otplatu."
      : "Mjesečni dio glavnice ostaje isti do zadnje rate. Ukupne rate padaju zbog smanjenja kamate."
  };

  box.innerHTML = `
    <h3 class="summary-heading">${mode === "ratu" ? "Smanji ratu" : "Skrati rok"} – detalji</h3>
    <div class="summary-grid">
      <div class="summary-item">
        <div class="summary-label">Početna mjesečna rata</div>
        <div class="summary-value">${formatCurrency(firstPayment)}</div>
      </div>
      <div class="summary-item">
        <div class="summary-label">Prijevremene uplate</div>
        <div class="summary-value">${formatCurrency(totalLump)}</div>
      </div>
      <div class="summary-item">
        <div class="summary-label">Štednja nakon otplate</div>
        <div class="summary-value">${formatCurrency(endSavings)}</div>
      </div>
    </div>

    <p class="model-description">${modelDescriptions[mode]}</p>
    ${warnHtml}
  `;
}

// Graf usporedbe strategija
const chartMetricLabels = {
  remaining: "Preostala glavnica",
  payment: "Mjesečna rata",
  interest: "Kumulativno plaćena kamata"
};
const compactNumber = new Intl.NumberFormat("hr-HR", {
  notation: "compact",
  maximumFractionDigits: 2
});

function buildChartSeries(result){
  const series = { remaining: [result.initialPrincipal], payment: [null], interest: [0] };
  let cumulativeInterest = 0;

  for(const row of result.rows){
    cumulativeInterest += row.interest;
    series.remaining.push(row.remaining);
    series.payment.push(row.payment);
    series.interest.push(cumulativeInterest);
  }

  return series;
}

function chartValue(series, month){
  const values = series[chartMetric];
  if(month < values.length) return values[month];
  // Nakon otplate nema glavnice ni novih rata, a plaćena kamata ostaje ista.
  return chartMetric === "interest" ? values[values.length - 1] : 0;
}

function niceChartStep(value){
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const fraction = value / magnitude;
  const factor = [1, 2, 2.5, 5, 10].find(candidate => candidate >= fraction);
  return (factor || 10) * magnitude;
}

function drawRepaymentChart(){
  const canvas = document.getElementById("repaymentChart");
  if(!chartSeries.length || !canvas.clientWidth) return;

  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const pixelRatio = window.devicePixelRatio || 1;
  const pixelWidth = Math.round(width * pixelRatio);
  const pixelHeight = Math.round(height * pixelRatio);
  if(canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if(canvas.height !== pixelHeight) canvas.height = pixelHeight;

  const ctx = canvas.getContext("2d");
  if(!ctx) return;
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const colors = getComputedStyle(canvas);
  const lineColors = [
    colors.getPropertyValue("--chart-ratu").trim(),
    colors.getPropertyValue("--chart-rok").trim()
  ];
  const maxMonths = Math.max(lastResultRatu.monthsToFinish, lastResultRok.monthsToFinish);
  const maxValue = Math.max(0.01, ...chartSeries.flatMap(series => series[chartMetric]));
  const yStep = Math.max(0.01, niceChartStep(maxValue / 4));
  const yTicks = Math.ceil(maxValue / yStep);
  const yMax = yTicks * yStep;
  const tickLabel = value => `${compactNumber.format(value)} €`;

  ctx.font = "12px system-ui, sans-serif";
  const left = Math.max(45, ctx.measureText(tickLabel(yMax)).width + 12);
  const right = width - 14;
  const top = 14;
  const bottom = height - 44;
  const plotWidth = right - left;
  const plotHeight = bottom - top;
  const x = month => left + month / maxMonths * plotWidth;
  const y = value => bottom - value / yMax * plotHeight;
  chartBounds = { left, plotWidth, maxMonths };

  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 1;
  ctx.strokeStyle = colors.getPropertyValue("--border-soft").trim();
  ctx.fillStyle = colors.getPropertyValue("--muted").trim();
  for(let tick = 0; tick <= yTicks; tick++){
    const value = yStep * tick;
    const tickY = y(value);
    ctx.beginPath();
    ctx.moveTo(left, tickY);
    ctx.lineTo(right, tickY);
    ctx.stroke();
    ctx.fillText(tickLabel(value), left - 7, tickY);
  }

  const yearUnit = maxMonths >= 24 ? 12 : 1;
  const timeMaximum = maxMonths / yearUnit;
  const timeStep = Math.max(1, niceChartStep(timeMaximum / (width < 500 ? 3 : 6)));
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  for(let tick = 0; tick <= timeMaximum; tick += timeStep){
    ctx.fillText(tick.toLocaleString("hr-HR"), x(tick * yearUnit), bottom + 7);
  }
  ctx.fillText(yearUnit === 12 ? "Godine otplate" : "Mjeseci otplate", (left + right) / 2, height - 14);

  chartSeries.forEach((series, index) => {
    ctx.strokeStyle = lineColors[index];
    ctx.lineWidth = 2.5;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.setLineDash(index === 0 ? [] : [7, 4]);
    ctx.beginPath();

    const firstMonth = chartMetric === "payment" ? 1 : 0;
    ctx.moveTo(x(firstMonth), y(chartValue(series, firstMonth)));
    for(let month = firstMonth + 1; month <= maxMonths; month++){
      const currentValue = chartValue(series, month);
      if(chartMetric === "payment"){
        ctx.lineTo(x(month), y(chartValue(series, month - 1)));
      }
      ctx.lineTo(x(month), y(currentValue));
    }
    ctx.stroke();
  });

  const selectedX = x(chartMonth);
  ctx.setLineDash([3, 4]);
  ctx.lineWidth = 1;
  ctx.strokeStyle = colors.getPropertyValue("--muted").trim();
  ctx.beginPath();
  ctx.moveTo(selectedX, top);
  ctx.lineTo(selectedX, bottom);
  ctx.stroke();
  ctx.setLineDash([]);

  chartSeries.forEach((series, index) => {
    const value = chartValue(series, chartMonth);
    if(value === null) return;
    ctx.beginPath();
    ctx.arc(selectedX, y(value), index === 0 ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fillStyle = lineColors[index];
    ctx.fill();
    ctx.strokeStyle = colors.getPropertyValue("--field").trim();
    ctx.lineWidth = 1.5;
    ctx.stroke();
  });
}

function selectChartMonth(month){
  if(!chartSeries.length) return;
  const maxMonths = Math.max(lastResultRatu.monthsToFinish, lastResultRok.monthsToFinish);
  chartMonth = Math.max(0, Math.min(Math.round(month), maxMonths));

  const slider = document.getElementById("chartMonth");
  const monthLabel = chartMonth === 0 ? "Početno stanje" : `${chartMonth}. mjesec`;
  slider.value = chartMonth;
  slider.setAttribute("aria-valuetext", monthLabel);
  document.getElementById("chartMonthLabel").textContent = monthLabel;
  document.getElementById("chartValueRatu").textContent = formatCurrency(chartValue(chartSeries[0], chartMonth));
  document.getElementById("chartValueRok").textContent = formatCurrency(chartValue(chartSeries[1], chartMonth));
  drawRepaymentChart();
}

function renderChart(){
  const hasResults = Boolean(lastResultRatu && lastResultRok);
  document.getElementById("chartEmpty").hidden = hasResults;
  document.getElementById("chartContent").hidden = !hasResults;
  if(!hasResults){
    chartSeries = [];
    chartBounds = null;
    return;
  }

  chartSeries = [buildChartSeries(lastResultRatu), buildChartSeries(lastResultRok)];
  const maxMonths = Math.max(lastResultRatu.monthsToFinish, lastResultRok.monthsToFinish);
  document.getElementById("chartMonth").max = maxMonths;
  document.getElementById("repaymentChart").setAttribute(
    "aria-label", `${chartMetricLabels[chartMetric]} za obje strategije. Odaberi mjesec klizačem za točne iznose.`
  );
  selectChartMonth(chartMonth ?? Math.round(maxMonths / 2));
}

// -----------------------
// Render tablice (aktivni model)
// -----------------------
function updateScheduleYears(rows){
  const select = document.getElementById("scheduleYear");
  const selectedYear = Number(select.value);
  const yearCount = Math.ceil(rows.length / 12);
  let options = '<option value="0">Sve godine</option>';

  for(let year = 1; year <= yearCount; year++){
    options += `<option value="${year}">${year}. godina</option>`;
  }

  select.innerHTML = options;
  select.value = selectedYear <= yearCount ? selectedYear : 0;
}

function renderTable(rows){
  const table = document.getElementById("scheduleTable");
  Array.from(table.tBodies).forEach(body => body.remove());

  let html = "";
  for(let i = 0; i < rows.length; i += 12){
    const months = rows.slice(i, i + 12);
    const year = Math.ceil(months[0].month / 12);
    html += `
      <tbody role="rowgroup" class="month-group">
        <tr role="row" class="year-heading">
          <th scope="rowgroup" role="rowheader" colspan="7">
            <div class="year-heading-content">
              <span>${year}. godina</span>
              <span class="year-range">Mjeseci ${months[0].month}–${months[months.length - 1].month}</span>
            </div>
          </th>
        </tr>
    `;

    for(const r of months){
      html += `
        <tr role="row" class="month-row${r.lump > 0 ? " lump-row" : ""}">
          <th scope="row" role="rowheader" class="col-left">${r.month}</th>
          <td role="cell" class="payment-cell" data-label="Redovna rata">
            <span class="payment-value">${formatCurrency(r.payment)}</span>
            ${r.payment > 0 ? `
              <meter class="payment-split" min="0" max="${r.payment}" value="${r.interest}" aria-hidden="true"></meter>
            ` : ""}
          </td>
          <td role="cell" class="interest-cell" data-label="Kamata">${formatCurrency(r.interest)}</td>
          <td role="cell" class="principal-cell" data-label="Glavnica (redovna)">${formatCurrency(r.principal)}</td>
          <td role="cell" data-label="Prijevremena uplata">${r.lump > 0 ? formatCurrency(r.lump) : "—"}</td>
          <td role="cell" data-label="Štednja na kraju mj.">${formatCurrency(r.savings)}</td>
          <td role="cell" class="remaining-cell" data-label="Preostala glavnica">${formatCurrency(r.remaining)}</td>
        </tr>
      `;
    }

    html += "</tbody>";
  }

  table.insertAdjacentHTML("beforeend", html || '<tbody role="rowgroup"></tbody>');
}

function summarizeYears(rows){
  const years = [];

  for(let i = 0; i < rows.length; i += 12){
    const months = rows.slice(i, i + 12);
    const lastMonth = months[months.length - 1];
    const totals = {
      year: Math.ceil(months[0].month / 12),
      monthCount: months.length,
      payment: 0,
      interest: 0,
      principal: 0,
      lump: 0,
      savings: lastMonth.savings,
      remaining: lastMonth.remaining
    };

    for(const month of months){
      totals.payment += month.payment;
      totals.interest += month.interest;
      totals.principal += month.principal;
      totals.lump += month.lump;
    }

    years.push(totals);
  }

  return years;
}

function renderScheduleDetails(rows, annual){
  const list = document.querySelector(".schedule-details");
  const entries = annual ? summarizeYears(rows) : rows;

  list.innerHTML = entries.map(r => {
    const heading = annual
      ? `${r.year}. godina (${r.monthCount} mj.)`
      : `Mjesec ${r.month}`;
    const paymentLabel = annual ? "Ukupno uplaćeno" : "Redovna rata";
    const lumpLabel = annual ? "Prijevremene uplate" : "Prijevremena uplata";
    const savingsLabel = annual ? "Preostala štednja" : "Štednja na kraju mjeseca";

    return `
      <details class="schedule-detail${r.lump > 0 ? " has-lump" : ""}">
        <summary>
          <span class="detail-heading">${heading}</span>
          <span class="detail-preview">
            <span class="detail-metric">
              <span>${paymentLabel}</span>
              <strong>${formatCurrency(annual ? r.payment + r.lump : r.payment)}</strong>
            </span>
            ${annual ? `
              <span class="detail-metric">
                <span>Ukupna kamata</span>
                <strong>${formatCurrency(r.interest)}</strong>
              </span>
              <span class="detail-metric">
                <span>${lumpLabel}</span>
                <strong>${formatCurrency(r.lump)}</strong>
              </span>
            ` : ""}
            <span class="detail-metric">
              <span>Preostala glavnica</span>
              <strong>${formatCurrency(r.remaining)}</strong>
            </span>
          </span>
        </summary>
        <dl class="detail-fields">
          ${annual ? `
            <dt>Ukupno redovne rate</dt>
            <dd>${formatCurrency(r.payment)}</dd>
          ` : `
            <dt>Kamata</dt>
            <dd>${formatCurrency(r.interest)}</dd>
            <dt>${lumpLabel}</dt>
            <dd>${formatCurrency(r.lump)}</dd>
          `}
          <dt>Redovna otplata glavnice</dt>
          <dd>${formatCurrency(r.principal)}</dd>
          ${!annual || r.savings >= HALF_CENT ? `
            <dt>${savingsLabel}</dt>
            <dd>${formatCurrency(r.savings)}</dd>
          ` : ""}
        </dl>
      </details>
    `;
  }).join("");

}

function renderSchedule(){
  const res = activeTab === "ratu" ? lastResultRatu : lastResultRok;
  const rows = res ? res.rows : [];
  const selectedYear = Number(document.getElementById("scheduleYear").value);
  const visibleRows = selectedYear
    ? rows.slice((selectedYear - 1) * 12, selectedYear * 12)
    : rows;
  const isTable = activeScheduleView === "table";
  const descriptions = {
    table: "Mjesečni iznosi grupirani po godinama. Plava pozadina označava prijevremenu uplatu glavnice.",
    monthly: "Otvori mjesec za detaljan izračun rate i štednje. Plava pozadina označava prijevremenu uplatu.",
    annual: "Otvori godinu za detaljne iznose. Prikazani su zbrojevi uplata i kamata te preostala glavnica na kraju razdoblja."
  };

  document.getElementById("scheduleEmpty").hidden = rows.length > 0;
  document.getElementById("scheduleContent").hidden = rows.length === 0;
  document.getElementById("scheduleTableView").hidden = !isTable;
  document.getElementById("scheduleDetailView").hidden = isTable;
  document.getElementById("scheduleDescription").textContent = descriptions[activeScheduleView];

  if(isTable){
    document.querySelector(".schedule-details").innerHTML = "";
    renderTable(visibleRows);
  } else {
    renderTable([]);
    renderScheduleDetails(visibleRows, activeScheduleView === "annual");
  }
}

// -----------------------
// Render cijelog UI-a za aktivni tab
// -----------------------
function renderUI(){
  const res = activeTab === "ratu" ? lastResultRatu : lastResultRok;
  const labelEl = document.querySelector(".activeModelLabel");
  const rows = res ? res.rows : [];

  renderComparison();
  renderSummary(res, allocationCurrent, activeTab);
  renderChart();
  updateScheduleYears(rows);
  renderSchedule();

  if(labelEl){
    labelEl.textContent = activeTab === "ratu" ? "Smanji ratu" : "Skrati rok";
  }
}

// -----------------------
// Glavna kalk funkcija
// -----------------------
function showCalculationError(message){
  const error = document.getElementById("calcError");
  error.textContent = message;
  error.hidden = false;
  document.getElementById("calcStatus").hidden = true;
  lastResultRatu = null;
  lastResultRok = null;
  renderUI();
}

function recalc(){
  if(!document.getElementById("calcForm").checkValidity()) return false;

  const principal = parseFloat(document.getElementById("principal").value);
  const rate = parseFloat(document.getElementById("rate").value);
  const years = parseFloat(document.getElementById("years").value);
  const type = document.getElementById("type").value;
  const allocation = parseFloat(document.getElementById("allocation").value);

  const reduce = generateScheduleReducePayment(principal, rate, years, type, allocation);
  const shorten = generateScheduleShortenTerm(principal, rate, years, type, allocation);
  if(!reduce || !shorten){
    showCalculationError("Uneseni podaci ili izračunati iznosi izvan su podržanog numeričkog raspona. Provjeri iznos kredita, kamatu, rok i mjesečni budžet.");
    return false;
  }

  document.getElementById("calcError").hidden = true;
  document.getElementById("calcStatus").hidden = true;
  allocationCurrent = allocation;
  lastResultRatu = reduce;
  lastResultRok = shorten;

  renderUI();
  return true;
}

// -----------------------
// Eventi
// -----------------------
document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("calcForm");
  const infoDialog = document.getElementById("simulationDialog");
  const chartCanvas = document.getElementById("repaymentChart");
  const chartButtons = document.querySelectorAll(".chart-controls [data-metric]");

  chartButtons.forEach(button => {
    button.addEventListener("click", () => {
      chartMetric = button.dataset.metric;
      chartButtons.forEach(item => {
        item.classList.toggle("active", item === button);
        item.setAttribute("aria-pressed", item === button);
      });
      renderChart();
    });
  });

  document.getElementById("chartMonth").addEventListener("input", event => {
    selectChartMonth(Number(event.target.value));
  });

  const selectFromPointer = event => {
    if(!chartBounds) return;
    const pointerX = event.clientX - chartCanvas.getBoundingClientRect().left;
    const month = Math.round((pointerX - chartBounds.left) / chartBounds.plotWidth * chartBounds.maxMonths);
    if(Math.max(0, Math.min(month, chartBounds.maxMonths)) !== chartMonth){
      selectChartMonth(month);
    }
  };
  chartCanvas.addEventListener("pointerdown", selectFromPointer);
  chartCanvas.addEventListener("pointermove", event => {
    if(event.pointerType === "mouse" || event.buttons > 0) selectFromPointer(event);
  });
  const chartObserver = new ResizeObserver(drawRepaymentChart);
  chartObserver.observe(chartCanvas);

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if(recalc() && window.matchMedia("(max-width: 899px)").matches){
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      document.getElementById("results").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
    }
  });

  document.getElementById("simulationInfo").addEventListener("click", () => {
    infoDialog.showModal();
  });

  infoDialog.addEventListener("click", (event) => {
    const bounds = infoDialog.getBoundingClientRect();
    if(event.target === infoDialog &&
       (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom)){
      infoDialog.close();
    }
  });

  form.addEventListener("input", () => {
    if(lastResultRatu && lastResultRok) document.getElementById("calcStatus").hidden = false;
  });

  form.addEventListener("invalid", () => {
    showCalculationError("Provjeri označena polja pa ponovno izračunaj otplatu.");
  }, true);

  document.getElementById("scheduleYear").addEventListener("change", renderSchedule);

  const viewButtons = document.querySelectorAll(".schedule-views .tab-button");
  if(window.matchMedia("(max-width: 600px)").matches){
    activeScheduleView = "annual";
  }
  viewButtons.forEach(btn => {
    btn.classList.toggle("active", btn.dataset.view === activeScheduleView);
    btn.setAttribute("aria-pressed", btn.dataset.view === activeScheduleView);
    btn.addEventListener("click", () => {
      activeScheduleView = btn.dataset.view;
      viewButtons.forEach(button => {
        button.classList.toggle("active", button === btn);
        button.setAttribute("aria-pressed", button === btn);
      });
      renderSchedule();
    });
  });

  // tabovi
  const modelButtons = document.querySelectorAll("#tabs .tab-button");
  modelButtons.forEach(btn => {
    btn.addEventListener("click", () => {
      activeTab = btn.getAttribute("data-tab");

      renderUI();
    });
  });

  // inicijalni primjer s default vrijednostima
  recalc();
});
