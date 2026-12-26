/**
 * @openshaper/io — file readers/writers for OpenShaper.
 *
 * Readers parse legacy/native board files into the pure `@openshaper/kernel`
 * board model; writers (DXF/STL/GCode/PDF/.board.json) are added in later phases.
 *
 * Implemented so far: the legacy BoardCAD-LE native `.brd` reader.
 */
export type { ImportWarning, ImportWarningSeverity } from './import-warning';
export { parseBrd, parseBrdFile } from './brd-reader';
export type { ParsedBrd, BrdMetadataValue } from './brd-reader';
export { brdUnwritableRefPoints, writeBrd } from './brd-writer';
export type { BrdWriteMetadata } from './brd-writer';
export { decodeXmlBytes, parseS3d, parseS3dx, readS3dLayers } from './s3d-reader';
export type { ParsedS3d, ParsedS3dx, S3dLayer } from './s3d-reader';
export { decryptBrd, isEncryptedBrd, latin1Encode } from './legacy-crypto';
export { parseSrf, SrfReadError } from './srf-reader';
export type { ParsedSrf } from './srf-reader';
export {
  writeBoardJson,
  readBoardJson,
  BoardJsonError,
  BOARD_JSON_VERSION,
  SECTIONS_JSON_VERSION,
  readBoardText,
  type BoardFile,
  type BoardJson,
  type ReadBoardJsonResult,
} from './board-json';
export {
  encodeShareFragment,
  encodeShareText,
  decodeShareFragment,
  decodeShareFile,
  shareCodecSupported,
  ShareLinkError,
  SHARE_ENVELOPE_VERSION,
  SHARE_URL_WARN_CHARS,
  SHARE_URL_MAX_CHARS,
  SHARE_DECODED_MAX_BYTES,
  type ShareLinkErrorCode,
} from './share-link';
