// ---------------------------------
// Globalni state
// ---------------------------------
let activeTab = "ratu"; // "ratu" (smanji ratu) ili "rok" (skrati rok)
let activeScheduleView = "table";
let lastResultRatu = null;
let lastResultRok = null;
let allocationCurrent = 0;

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

  return { rows, totalInterest, totalLump, monthsToFinish: rows.length, plannedMonths: N, loanType };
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
  const tbody = document.querySelector("#scheduleTable tbody");

  let html = "";
  rows.forEach(r => {
    html += `
      <tr class="${r.lump > 0 ? "lump-row" : ""}">
        <th scope="row" class="col-left">${r.month}</th>
        <td>${formatCurrency(r.payment)}</td>
        <td>${formatCurrency(r.interest)}</td>
        <td>${formatCurrency(r.principal)}</td>
        <td>${r.lump > 0 ? formatCurrency(r.lump) : "—"}</td>
        <td>${formatCurrency(r.savings)}</td>
        <td>${formatCurrency(r.remaining)}</td>
      </tr>
    `;
  });

  tbody.innerHTML = html;
  document.querySelector(".table-wrapper").scrollTop = 0;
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
    const paymentLabel = annual ? "Redovne rate" : "Redovna rata";
    const lumpLabel = annual ? "Prijevremene uplate" : "Prijevremena uplata";
    const savingsLabel = annual ? "Štednja na kraju razdoblja" : "Štednja na kraju mjeseca";

    return `
      <details class="schedule-detail${r.lump > 0 ? " has-lump" : ""}">
        <summary>
          <span class="detail-heading">${heading}</span>
          <span class="detail-preview">
            <span class="detail-metric">
              <span>${paymentLabel}</span>
              <strong>${formatCurrency(r.payment)}</strong>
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
          ${annual ? "" : `
            <dt>Kamata</dt>
            <dd>${formatCurrency(r.interest)}</dd>
            <dt>${lumpLabel}</dt>
            <dd>${formatCurrency(r.lump)}</dd>
          `}
          <dt>Redovna otplata glavnice</dt>
          <dd>${formatCurrency(r.principal)}</dd>
          <dt>${savingsLabel}</dt>
          <dd>${formatCurrency(r.savings)}</dd>
        </dl>
      </details>
    `;
  }).join("");

  list.scrollTop = 0;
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
    table: "Svaki red prikazuje jedan mjesec otplate. Plava pozadina označava prijevremenu uplatu glavnice.",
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
    document.querySelector("#scheduleTable tbody").innerHTML = "";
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
  const tableWrapper = document.querySelector(".table-wrapper");
  const swipeHint = document.querySelector(".swipe-hint");

  const tableObserver = new ResizeObserver(() => {
    swipeHint.hidden = tableWrapper.scrollWidth <= tableWrapper.clientWidth;
  });
  tableObserver.observe(tableWrapper);
  tableObserver.observe(document.getElementById("scheduleTable"));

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
    activeScheduleView = "monthly";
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
