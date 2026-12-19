import test from 'node:test';
import assert from 'node:assert/strict';
import {describePostCloseDaytrade as describe} from '../../postclose-pricecard-v1.mjs';

test('formal long uses archived prices, no-chase gate and planned-only status', () => {
    const r=describe({side:'long',state:'candidate',candidate:{entry:1020.5,stop:1008,noChase:1020.5}});
    assert.equal(r.priceLine,'觸發價（買進）：1,020.50 元｜止損價（賣出）：1,008 元');
    assert.equal(r.status,'待盤中確認');
    assert.equal(r.detail,'開盤若高於 1,020.50 元，不追價。');
});
test('current short candidate has no archived plan: no inferred quotes', () => {
    const r=describe({side:'short',state:'candidate',candidate:{close:100,ma5:99}});
    assert.match(r.detail,/未提供.*放空與回補/);
    assert.equal(r.priceLine,'');
    assert.equal(r.entry,null);
    assert.equal(r.stop,null);
});
test('verified short price labels distinguish short sell and cover', () => {
    const r=describe({side:'short',state:'candidate',candidate:{entry:100,stop:101.5,noChase:99}});
    assert.match(r.priceLine,/賣出放空.*買回/);
    assert.match(r.detail,/低於 99 元，不追空/);
});
test('unverified or not-listed cannot expose stray prices', () => {
    for(const state of ['unverified','not-listed',undefined,'partial']){
        const r=describe({side:'long',state,candidate:{entry:100,stop:99}});
        assert.equal(r.priceLine,'');
        assert.notEqual(r.status,'待盤中確認');
    }
});
test('rejects missing, strings, non-finite, wrong-direction, same display price pairs', () => {
    for(const [side,entry,stop] of [['short',100,90],['long',100,105],['long','100',90],
        ['long',Infinity,99],['long',100,undefined],['long',100,0],
        ['long',1.003,1.001],['short',1.001,1.002]]){
        assert.equal(describe({side,state:'candidate',candidate:{entry,stop}}).priceLine,'');
    }
    assert.equal(describe({side:'mixed',state:'candidate'}),null);
});
test('an optional invalid no-chase number does not fabricate or break a valid pair', () => {
    const r=describe({side:'long',state:'candidate',candidate:{entry:100,stop:99,noChase:90}});
    assert.equal(r.noChase,null);
    assert.match(r.detail,/不等於已觸發/);
});
