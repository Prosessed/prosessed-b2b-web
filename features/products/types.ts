// Products Feature Types

export interface Product {
  item_code: string
  item_name: string
  rate: number
  price_list_rate?: number
  /** Image URLs from API (listing and item detail). */
  image?: string[]
  item_group?: string
  uom?: string
  default_sales_uom?: string
  stock_uom?: string
  stock?: number
  brand?: string
  /** Comma-separated tags from API (get_items_with_tags, item_detail, vtwo). */
  tags?: string
  /** When enabled, detail page prices come from quantity_pricing tiers (not top-level rate). */
  quantity_pricing?: {
    enabled?: boolean | number | string | null
    pricing_mode?: string | null
    uoms?: Array<{
      uom: string
      base_rate: number
      tiers: Array<{ min_qty: number; rate: number }>
    }> | null
  }
}

export interface ProductTag {
  type: 'hot-deal' | 'best-seller' | 'new' | 'limited'
  discount?: number
}

export interface ProductFilters {
  item_group?: string
  page?: number
  page_size?: number
  search_term?: string
  is_search?: boolean
  sortByQty?: 'asc' | 'desc'
  filterByBrand?: string | string[]
  inStockOnly?: boolean
  qty?: number
}

export interface SearchResult {
  items: Product[]
  categories?: Array<{ label: string }>
  brands?: Array<{ label: string }>
  pagination?: {
    total_records: number
    current_page: number
    page_size: number
  }
}
