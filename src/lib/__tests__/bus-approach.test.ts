import { busApproach, distanceAlongShape } from '@/lib/bus-approach';
import type { ShapePoint } from '@/lib/mtd';

// A straight route north along one street: a point every 0.001° of latitude (about 110.5 m),
// with stops A, B, C, and then yours.
const STEP_METERS = 110.54;
const stopAt: Record<number, string> = { 2: 'A:1', 4: 'B:1', 6: 'C:1', 8: 'MINE:1' };
const shape: ShapePoint[] = Array.from({ length: 11 }, (_, index) => ({
  latitude: 40.1 + index * 0.001,
  longitude: -88.22,
  distance: index * STEP_METERS,
  stopId: stopAt[index] ?? null,
}));
const busAt = (latitude: number, longitude = -88.22) => ({ latitude, longitude });

describe('distanceAlongShape', () => {
  it('measures how far along the route a point is, between shape points too', () => {
    expect(distanceAlongShape(shape, busAt(40.1035))).toBeCloseTo(3.5 * STEP_METERS, 0);
  });

  it('ignores a bus that is nowhere near the route', () => {
    expect(distanceAlongShape(shape, busAt(40.104, -88.23))).toBeNull();
  });
});

describe('busApproach', () => {
  it('counts the stops left before yours, including yours', () => {
    expect(busApproach(shape, busAt(40.1035), 'MINE:1')).toEqual({
      status: 'coming',
      stopsAway: 3,
      lastStopId: 'A:1',
    });
    expect(busApproach(shape, busAt(40.107), 'MINE:1')).toEqual({
      status: 'coming',
      stopsAway: 1,
      lastStopId: 'C:1',
    });
  });

  it('says when the bus is at your stop or has passed it', () => {
    expect(busApproach(shape, busAt(40.108), 'MINE:1')).toEqual({ status: 'at-stop' });
    expect(busApproach(shape, busAt(40.1095), 'MINE:1')).toEqual({ status: 'passed' });
  });

  it('matches another point of the same stop, and gives up when yours is not on the route', () => {
    expect(busApproach(shape, busAt(40.1035), 'MINE:2')).toMatchObject({ stopsAway: 3 });
    expect(busApproach(shape, busAt(40.1035), 'ELSEWHERE:1')).toBeNull();
  });
});
