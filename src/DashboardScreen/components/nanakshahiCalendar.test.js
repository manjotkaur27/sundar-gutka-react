import { getNanakshahiDate } from "../../services/dashboard/nanakshahiDate";
import {
  buildNanakshahiWeekRows,
  getCurrentNanakshahiYM,
  getNanakshahiMonthInfo,
  toGurmukhiDigits,
} from "./nanakshahiCalendar";

describe("nanakshahiCalendar", () => {
  it("converts numbers to Gurmukhi digits", () => {
    expect(toGurmukhiDigits(1)).toBe("੧");
    expect(toGurmukhiDigits(30)).toBe("੩੦");
    expect(toGurmukhiDigits(558)).toBe("੫੫੮");
  });

  it("builds Maghar 558 dynamically with 30 days and Gurmukhi month/year", () => {
    const info = getNanakshahiMonthInfo(558, 9);
    expect(info.monthGurmukhi).toBe("ਮੱਘਰ");
    expect(info.yearGurmukhi).toBe("੫੫੮");
    expect(info.days).toHaveLength(30);
    expect(info.days[0].gurmukhiDay).toBe("੧");
    expect(info.days[29].gurmukhiDay).toBe("੩੦");
    expect(info.gregorianMonths.length).toBeGreaterThanOrEqual(2);
  });

  it("arranges days into 7-column Sunday-first rows", () => {
    const info = getNanakshahiMonthInfo(558, 9);
    const rows = buildNanakshahiWeekRows(info.days);
    expect(rows.length).toBeGreaterThanOrEqual(5);
    rows.forEach((row) => expect(row).toHaveLength(7));
  });

  it("matches the SGPC header date for Dec 10, 2026 (25 Maghar 558) and Jan 5, 2027 (21 Poh 558)", () => {
    const dec10 = new Date(2026, 11, 10);
    const dec10YM = getCurrentNanakshahiYM(dec10);
    expect(dec10YM).toEqual({ nsYear: 558, nsMonth: 9 });
    const maghar = getNanakshahiMonthInfo(dec10YM.nsYear, dec10YM.nsMonth);
    const dec10Entry = maghar.days.find((d) => d.dateStr === "2026-12-10");
    expect(dec10Entry?.nsDay).toBe(getNanakshahiDate(dec10).day);
    expect(dec10Entry?.nsDay).toBe(25);

    const jan5 = new Date(2027, 0, 5);
    const jan5YM = getCurrentNanakshahiYM(jan5);
    expect(jan5YM).toEqual({ nsYear: 558, nsMonth: 10 });
    const poh = getNanakshahiMonthInfo(jan5YM.nsYear, jan5YM.nsMonth);
    const jan5Entry = poh.days.find((d) => d.dateStr === "2027-01-05");
    expect(jan5Entry?.nsDay).toBe(getNanakshahiDate(jan5).day);
    expect(jan5Entry?.nsDay).toBe(21);
  });
});
