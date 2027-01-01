import test from 'node:test'
import assert from 'node:assert/strict'
import { forecastAt, localTemperature } from './localForecast.ts'
const start = Date.parse('2027-01-01T12:00:00Z')
const hour = 3600000
const iso = t => new Date(t).toISOString()
const hours = Array.from({length: 9}, (_, i) => ({startTime:iso(start+i*hour),endTime:iso(start+(i+1)*hour),temperature:40+i*2}))
const now = start+hour/2
const rows = [{observed_at:iso(now),temp_f:47}]
test('interpolates forecast to observation time',()=>assert.equal(forecastAt(hours,now),41))
test('warm bias corrects near-term forecast',()=>assert.ok(localTemperature(hours,rows,start+hour,now)>42))
test('cold bias corrects near-term forecast',()=>assert.ok(localTemperature(hours,[{observed_at:iso(now),temp_f:35}],start+hour,now)<42))
test('correction fades after six hours',()=>assert.equal(localTemperature(hours,rows,start+7*hour,now),54))
test('stale and missing observations use NWS fallback',()=>{assert.equal(localTemperature(hours,rows,start+hour,now+11*60000),null);assert.equal(localTemperature(hours,[],start+hour,now),null)})
test('trend increases adjustment if station warming faster',()=>{const history=[{observed_at:iso(start),temp_f:40},...rows];assert.ok(localTemperature(hours,history,start+hour,now)>=localTemperature(hours,rows,start+hour,now))})
