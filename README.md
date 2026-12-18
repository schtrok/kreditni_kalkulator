# Kalkulator stambenog kredita i prijevremene otplate

Web aplikacija za usporedbu dvije strategije godišnje prijevremene otplate stambenog kredita uz isti mjesečni budžet. Prikazuje trajanje otplate, ukupno plaćenu kamatu, buduće mjesečne rate i preostalu glavnicu.

Sve se računa u pregledniku. Podaci se ne šalju na poslužitelj.

## Strategije otplate

### Smanji ratu

Nakon godišnje prijevremene uplate preostala glavnica raspoređuje se na preostale mjesece ugovorenog roka. Ovisno o načinu otplate, ponovno se izračunava iznos anuiteta ili fiksni mjesečni dio glavnice. Niže rate ostavljaju više novca za štednju i sljedeću prijevremenu uplatu. Kredit može biti potpuno otplaćen i prije ugovorenog roka.

### Skrati rok

Nakon godišnje prijevremene uplate nastavljaš plaćati isti anuitet ili isti mjesečni dio glavnice, ovisno o načinu otplate. Kod otplate s fiksnim dijelom glavnice ukupna rata s vremenom pada zbog smanjenja kamate. Dodatne uplate mogu skratiti trajanje otplate.

## Podaci o kreditu

- **Iznos kredita (glavnica)** – iznos koji posuđuješ u eurima.
- **Godišnja nominalna kamatna stopa (NKS)** – fiksna godišnja stopa iz ugovora. Mjesečna kamatna stopa dobiva se dijeljenjem NKS-a s 12.
- **Ugovoreni rok otplate** – početni rok u godinama, primjerice 30 godina odnosno 360 mjeseci.
- **Način otplate**
  - **Anuiteti** – jednake mjesečne rate između godišnjih prilagodbi. Kamata pada, a dio rate za glavnicu raste.
  - **Fiksni dio glavnice** – jednaki mjesečni dijelovi glavnice uz kamatu na preostali dug. Ukupna rata pada kako se glavnica smanjuje.
- **Mjesečni budžet za otplatu** – iznos namijenjen redovnoj rati i štednji za prijevremenu otplatu. Ako je rata 700 €, a budžet 900 €, mjesečno odvajaš 200 € u štednju.

Ako je redovna rata veća od budžeta, kalkulator prikazuje upozorenje i pretpostavlja da razliku možeš pokriti drugim sredstvima. Štednja se u tim mjesecima ne povećava.

## Kako se računa otplata

Mjesečna kamata izračunava se na stanje glavnice na početku mjeseca. Nakon redovne rate glavnica se umanjuje za otplaćeni dio glavnice, a razlika između budžeta i rate dodaje se štednji.

Svakih 12 mjeseci, nakon redovne rate, uplaćuje se akumulirana štednja do visine preostalog duga. Kod strategije **Smanji ratu** izračunava se nova rata za preostali rok. Kod strategije **Skrati rok** ugovoreni anuitet ili mjesečni dio glavnice nastavlja se primjenjivati do zadnje rate.

Za anuitete se koristi standardna formula `A = P × r / (1 − (1 + r)⁻ⁿ)`, gdje je `P` preostala glavnica, `r` mjesečna kamatna stopa u decimalnom obliku, a `n` broj preostalih ugovorenih mjeseci. Pri nultoj kamati anuitet je `P / n`. Posljednja rata prilagođava se preostaloj glavnici.

Preostala štednja može se zadržati ako kredit završi redovnom ratom prije sljedeće godišnje uplate ili ako je preostali dug manji od ušteđenog iznosa.

## Pregled rezultata

Usporedba prikazuje ukupno plaćenu kamatu i trajanje otplate za obje strategije istodobno. Odabirom jedne strategije prikazuje se njezina početna mjesečna rata, ukupne prijevremene uplate, štednja preostala nakon zatvaranja kredita i pripadajući otplatni plan.

Interaktivni graf prikazuje preostalu glavnicu, mjesečnu ratu ili kumulativno plaćenu kamatu za obje strategije. Odaberi mjesec dodirom grafa, pokazivačem miša ili klizačem za usporedbu točnih iznosa.

Otplatni plan nudi tri prikaza.

- **Tablica** – svi mjesečni iznosi grupirani po godinama. Na uskim zaslonima kronološki prikaz uključuje grafički omjer kamate i glavnice unutar mjesečne rate.
- **Mjesečni detalji** – sklopivi prikaz svakog mjeseca s iznosima kamate, glavnice, štednje i prijevremene uplate.
- **Godišnji pregled** – ukupno uplaćeno (redovne rate i prijevremene uplate), kamata, prijevremene uplate i preostala glavnica. Otvaranjem godine dostupni su i ostali iznosi.

Svaki se prikaz može filtrirati prema godini otplate. Na telefonima se početno prikazuje godišnji pregled. Plava pozadina označava razdoblja s prijevremenim uplatama.

## Pretpostavke i preciznost

Simulacija pretpostavlja fiksnu nominalnu kamatnu stopu, štednju bez kamata i godišnje prijevremene uplate bez naknada. Za ukupni trošak kredita treba uzeti u obzir EKS, naknade, osiguranje i način obračuna iz stvarnog ugovora.

Izračun koristi punu numeričku preciznost, dok se iznosi prikazuju zaokruženi na dvije decimale. Preostali dug manji od pola centa smatra se podmirenim. Bankovni obračun i zaokruživanje svake pojedine rate mogu dati drukčije iznose.

Kalkulator podržava najviše 10.000 mjeseci otplate (833 godine u obrascu). Ako uneseni ili izračunati iznosi premašuju podržani numerički raspon, prikazuje se poruka o pogrešci.

## Pokretanje

1. Otvori `index.html` u pregledniku uz `style.css`, `script.js` i `favicon.ico` u istom direktoriju.
2. Unesi podatke o kreditu i klikni **Izračunaj otplatu**.
3. Prebacuj se između strategija **Smanji ratu** i **Skrati rok** te odaberi željeni prikaz otplatnog plana.

Gumb s informacijama uz naslov podataka o kreditu otvara objašnjenje simulacije i njezinih pretpostavki.

Aplikacija koristi HTML, CSS i JavaScript bez vanjskih biblioteka, poslužitelja ili postupka izgradnje.

## Napomena o autorstvu

Izvorni kalkulator i README izrađeni su uz pomoć LLM asistenta (GPT-5 Thinking) na temelju korisničkih uputa. Kalkulator služi za informativnu usporedbu scenarija otplate.
