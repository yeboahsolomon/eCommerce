"use client";

import React, { useEffect, useRef, useState } from "react";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import ProductCard from "./ProductCard";
import { Product } from "@/types";

interface VirtualProductGridProps {
  products: Product[];
}

/** Narrowest a product card may get before we drop a column. */
const MIN_CARD_WIDTH = { phone: 150, wide: 200 };
const MAX_COLUMNS = 6;

export default function VirtualProductGrid({ products }: VirtualProductGridProps) {
  const [columns, setColumns] = useState(2); // default mobile
  const containerRef = useRef<HTMLDivElement>(null);
  const isEmpty = products.length === 0;

  // Columns follow the grid's own width (not the window), so the grid fits
  // next to a filter sidebar and fills wide screens.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const width = el.clientWidth;
      const gap = width < 640 ? 16 : 24;
      const min = width < 640 ? MIN_CARD_WIDTH.phone : MIN_CARD_WIDTH.wide;
      setColumns(Math.max(2, Math.min(MAX_COLUMNS, Math.floor((width + gap) / (min + gap)))));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isEmpty]);

  const numRows = Math.ceil(products.length / columns);

  const virtualizer = useWindowVirtualizer({
    count: numRows,
    estimateSize: () => 400, // Estimated card height
    overscan: 3,
  });

  if (products.length === 0) {
    return (
      <div className="text-center py-10 text-slate-500">
        No products found.
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      style={{
        height: `${virtualizer.getTotalSize()}px`,
        width: "100%",
        position: "relative",
      }}
    >
      {virtualizer.getVirtualItems().map((virtualRow) => {
        const startIdx = virtualRow.index * columns;
        const rowProducts = products.slice(startIdx, startIdx + columns);

        return (
          <div
            key={virtualRow.key}
            ref={virtualizer.measureElement}
            data-index={virtualRow.index}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "100%",
              transform: `translateY(${virtualRow.start}px)`,
              // Same column count as the row slicing above
              gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
            }}
            className="grid gap-4 sm:gap-6 pb-4 sm:pb-6"
          >
            {rowProducts.map((product) => (
              <ProductCard key={product.id} product={product} eager={virtualRow.index === 0} />
            ))}
          </div>
        );
      })}
    </div>
  );
}
