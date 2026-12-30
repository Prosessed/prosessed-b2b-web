import { describe, expect, it } from "vitest"
import {
  collectVisibleItemGroups,
  defaultNewArrivalsWindow,
  filterCustomerVisibleArrivals,
  groupSubmittedReceiptLines,
  normalizeArrivalRows,
  paginateNewArrivals,
  type PurchaseReceiptLine,
} from "@/lib/new-arrivals/rules"

const line = (partial: Partial<PurchaseReceiptLine> & Pick<PurchaseReceiptLine, "item_code">): PurchaseReceiptLine => ({
  item_name: partial.item_name || partial.item_code,
  item_group: partial.item_group || "Milk",
  warehouse: partial.warehouse || "Sydney Warehouse - BFPL",
  qty: partial.qty ?? 1,
  posting_date: partial.posting_date || "2026-12-01",
  docstatus: partial.docstatus ?? 1,
  company: partial.company || "Development",
  purchase_receipt: partial.purchase_receipt || "PR-1",
  ...partial,
})

describe("new arrivals date window", () => {
  it("uses the last 2 calendar months through today", () => {
    expect(defaultNewArrivalsWindow("2026-12-30")).toEqual({
      from: "2026-10-30",
      to: "2026-12-30",
    })
  })

  it("keeps receipts on the window edges and drops dates outside it", () => {
    const window = defaultNewArrivalsWindow("2026-12-30")
    const rows = groupSubmittedReceiptLines(
      [
        line({ item_code: "EDGE-FROM", posting_date: "2026-10-30", purchase_receipt: "PR-FROM" }),
        line({ item_code: "EDGE-TO", posting_date: "2026-12-30", purchase_receipt: "PR-TO" }),
        line({ item_code: "TOO-OLD", posting_date: "2026-10-29", purchase_receipt: "PR-OLD" }),
        line({ item_code: "FUTURE", posting_date: "2026-12-31", purchase_receipt: "PR-FUTURE" }),
      ],
      { company: "Development", window }
    )

    expect(rows.map((row) => row.item_code)).toEqual(["EDGE-TO", "EDGE-FROM"])
  })
})

describe("new arrivals grouping", () => {
  it("groups submitted receipts by item, sums qty, and keeps the latest posting date", () => {
    const window = defaultNewArrivalsWindow("2026-12-30")
    const rows = groupSubmittedReceiptLines(
      [
        line({
          item_code: "MILK",
          qty: 2,
          posting_date: "2026-11-03",
          purchase_receipt: "PR-1",
        }),
        line({
          item_code: "MILK",
          qty: 5,
          posting_date: "2026-11-18",
          purchase_receipt: "PR-2",
        }),
        line({
          item_code: "MILK",
          qty: 9,
          posting_date: "2026-11-20",
          docstatus: 0,
          purchase_receipt: "PR-DRAFT",
        }),
        line({
          item_code: "OTHER-CO",
          company: "Another Company",
          posting_date: "2026-12-01",
        }),
      ],
      { company: "Development", window }
    )

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      item_code: "MILK",
      received_qty: 7,
      arrival_date: "2026-11-18",
      purchase_receipt: "PR-1,PR-2",
    })
  })
})

describe("new arrivals sorting", () => {
  it("sorts by arrival date descending, then item code", () => {
    const rows = normalizeArrivalRows(
      [
        { item_code: "B", item_name: "B", arrival_date: "2026-11-18", received_qty: 1 },
        { item_code: "A", item_name: "A", arrival_date: "2026-11-18", received_qty: 1 },
        { item_code: "C", item_name: "C", arrival_date: "2026-12-01", received_qty: 1 },
        { item_code: "OLD", item_name: "Old", arrival_date: "2026-10-01", received_qty: 1 },
      ],
      defaultNewArrivalsWindow("2026-12-30")
    )

    expect(rows.map((row) => row.item_code)).toEqual(["C", "A", "B"])
  })
})

describe("new arrivals customer visibility", () => {
  it("keeps only item groups on the customer tree", () => {
    const visible = collectVisibleItemGroups([
      {
        value: "All Item Groups",
        children: [{ value: "Milk" }, { value: "Snacks", children: [{ value: "Biscuits" }] }],
      },
    ])
    const rows = filterCustomerVisibleArrivals(
      normalizeArrivalRows(
        [
          { item_code: "MILK", item_name: "Milk", item_group: "Milk", arrival_date: "2026-12-01", received_qty: 1 },
          { item_code: "PHONE", item_name: "Phone", item_group: "Mobile", arrival_date: "2026-12-02", received_qty: 1 },
          { item_code: "OREO", item_name: "Oreo", item_group: "Biscuits", arrival_date: "2026-12-03", received_qty: 1 },
        ],
        defaultNewArrivalsWindow("2026-12-30")
      ),
      visible
    )

    expect(rows.map((row) => row.item_code)).toEqual(["OREO", "MILK"])
  })

  it("does not hide the list when the customer tree is empty", () => {
    const rows = filterCustomerVisibleArrivals(
      normalizeArrivalRows(
        [{ item_code: "MILK", item_group: "Milk", arrival_date: "2026-12-01", received_qty: 1 }],
        defaultNewArrivalsWindow("2026-12-30")
      ),
      new Set()
    )
    expect(rows).toHaveLength(1)
  })
})

describe("new arrivals pagination", () => {
  it("pages the grouped list", () => {
    const rows = normalizeArrivalRows(
      [
        { item_code: "A", arrival_date: "2026-12-03", received_qty: 1 },
        { item_code: "B", arrival_date: "2026-12-02", received_qty: 1 },
        { item_code: "C", arrival_date: "2026-12-01", received_qty: 1 },
      ],
      defaultNewArrivalsWindow("2026-12-30")
    )
    const page = paginateNewArrivals(rows, 2, 2)
    expect(page.items.map((row) => row.item_code)).toEqual(["C"])
    expect(page.pagination).toMatchObject({
      total_records: 3,
      current_page: 2,
      has_next_page: false,
      has_previous_page: true,
    })
  })
})
