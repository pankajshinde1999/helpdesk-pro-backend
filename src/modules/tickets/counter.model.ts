import { Schema, model, type ClientSession } from 'mongoose';

interface CounterDoc {
  _id: string;
  seq: number;
}

const counterSchema = new Schema<CounterDoc>({ _id: String, seq: Number }, { collection: 'counters', versionKey: false });
export const CounterModel = model<CounterDoc>('Counter', counterSchema);

/** Atomic sequence → "HD-000105". */
export async function nextTicketNo(session?: ClientSession): Promise<string> {
  const c = await CounterModel.findOneAndUpdate({ _id: 'ticket' }, { $inc: { seq: 1 } }, { new: true, upsert: true, session });
  return `HD-${String(c!.seq).padStart(6, '0')}`;
}
