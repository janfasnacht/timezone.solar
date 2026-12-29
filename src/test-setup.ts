import { setPieceReader } from '@/engine/city-table'

/** A test that asks for a small place gets it from the generator, with no server. */
setPieceReader(async (piece) => {
  const { buildCityData } = await import('../scripts/lib/city-table')
  return buildCityData().pieces.get(piece)!
})
