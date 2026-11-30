// "Maker - Model" of a sensor, from what stasiun_history holds. There is no model column: the model
// is read from the name of the sensor's response, stored in `paz.name`.

// history_app saves an internal identifier when the metadata has no manufacturer.
const isInternalId = (text) => /^Sensor[/#]/.test(text);

// "TrilliumCompact20.20.753" -> "TrilliumCompact20", but "STS-2.5" stays.
const baseModel = (text) => text.split('_')[0].replace(/(\.\d+){2,}$/, '') || null;

/**
 * Maker and model named by a response, each null when not stated. Known forms:
 *   NRL/<maker>/<model>.<period>.<gain>/<stage>      NRL/Guralp/CMG3T.120.1500/1
 *   NRL/ResponsePAZ/<maker>_<model>_.../<stage>
 *   <agency>:[<set>:]<model>/...                     GFZ:IA1980:Trillium-120/g=1200
 * Anything else, such as "IA.BATI.BHZ.2026...", says nothing about the instrument.
 */
export function parseResponseName(name) {
  const unknown = { maker: null, model: null };
  if (typeof name !== 'string') return unknown;

  const parts = name.split('/');
  if (parts[0] === 'NRL' && parts.length > 2) {
    if (parts[1] === 'ResponsePAZ') {
      const [maker, model] = parts[2].split('_');
      return { maker: maker || null, model: model ? baseModel(model) : null };
    }
    return { maker: parts[1] || null, model: baseModel(parts[2]) };
  }

  if (/^[A-Za-z]+:/.test(name)) {
    return { maker: null, model: name.split(':').pop().split('/')[0] || null };
  }
  return unknown;
}

/** What is known about one history row: `{ name, model }`. */
export function describeSensor({ sensor_name: sensorName, response_name: responseName }) {
  const { maker, model } = parseResponseName(responseName);
  const stored = sensorName && !isInternalId(sensorName) ? sensorName : null;
  return { name: stored ?? maker, model };
}

/** "Name - Model", whichever of the two is known, or "Unknown". */
export function sensorLabel({ name, model }) {
  const parts = [name, model].filter(Boolean);
  return parts.length > 0 ? parts.join(' - ') : 'Unknown';
}
