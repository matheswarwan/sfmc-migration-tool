import { NextRequest, NextResponse } from 'next/server';
import { getState } from '@/lib/scanStore';

export async function GET(req: NextRequest) {
  const scanId = req.nextUrl.searchParams.get('scanId');
  if (!scanId) {
    return NextResponse.json({ error: 'Missing scanId' }, { status: 400 });
  }

  const state = getState(scanId);
  if (!state) {
    return NextResponse.json({ error: 'Scan not found' }, { status: 404 });
  }

  // Don't expose credentials in the response
  const { credentials: _, ...safeState } = state;
  return NextResponse.json(safeState);
}
