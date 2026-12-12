# Demo corpus

Every document in this folder is **synthetic**. The sites, prices, rules and reports were written for the
demonstration and describe no real market, law or company. Origins use the reserved `.example` domain.

The corpus exists so that the whole pipeline can be run, tested and benchmarked with no network and no model:
`node src/cli.ts demo` searches these documents exactly as it would search the web.

Each file holds one document or a list of documents in the shape of `src/research/types.ts` `Doc`.
