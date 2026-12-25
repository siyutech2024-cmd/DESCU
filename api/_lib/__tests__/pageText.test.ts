import { asksOf, readAsk, readInline, readText, slugOf } from '../domain/pageText';
import { contactOf } from '../domain/contact';
import { readTrends } from '../services/hotService';
import { tellMessage } from '../../../src/features/wanted/tellMessage';

describe('texts written in the back office', () => {
    it('reads headings, lists, tables, links and the lines for goods', () => {
        const blocks = readText('Primero **esto** y [las bolsas](/mayoreo/c/bolsas-de-regalo).\nSigue aquí.\n\n## Qué llevar\n- uno\n- dos\n\n1. a\n2. b\n\n| Producto | Precio |\n| --- | --- |\n| Globo | 9 |\n\n{{mayoreo: globos, 4}}\n### Más\n{{cuenta: m-0001, 35.50}}');
        expect(blocks.map(b => b.b)).toEqual(['p', 'h2', 'ul', 'ol', 'table', 'ask', 'h3', 'ask']);
        expect(blocks[0]).toEqual({ b: 'p', text: [{ t: 'text', text: 'Primero ' }, { t: 'bold', text: 'esto' }, { t: 'text', text: ' y ' }, { t: 'link', text: 'las bolsas', href: '/mayoreo/c/bolsas-de-regalo' }, { t: 'text', text: '. Sigue aquí.' }] });
        expect(asksOf(blocks)).toEqual([{ do: 'mayoreo', what: 'globos', many: 4 }, { do: 'cuenta', code: 'M-0001', price: 35.5 }]);
    });
    it('makes links only to DESCU and to secure addresses', () => {
        expect(readInline('[a](javascript:alert(1)) [b](//evil.com/x) [c](https://trends.google.com/x) [d](http://x.com)').filter(x => x.t === 'link').map(x => x.text)).toEqual(['c']);
    });
    it('shows nothing for a line that makes no sense', () => {
        expect(readAsk('{{usado: "iphone 13", 6}}')).toEqual({ do: 'usado', what: 'iphone 13', many: 6 });
        expect(readAsk('{{lista: papeleria, 3000}}')).toEqual({ do: 'lista', shop: 'papeleria', budget: 3000 });
        expect(readAsk('{{codigos: M-0001, m-0002 x}}')).toEqual({ do: 'codigos', codes: ['M-0001', 'M-0002'] });
        expect(readAsk('{{codigos: M-0001 M-0002, calcetines}}')).toEqual({ do: 'codigos', codes: ['M-0001', 'M-0002'], more: 'calcetines' });
        expect(readAsk('{{codigos: M-0001, M-0002, "rosa artificial"}}')).toEqual({ do: 'codigos', codes: ['M-0001', 'M-0002'], more: 'rosa artificial' });
        expect(readAsk('{{surtido: M-0001.24 m-0002, M-0003.12_M-0001.6 x.3}}')).toEqual({ do: 'surtido', items: [{ code: 'M-0001', pieces: 24 }, { code: 'M-0002', pieces: 1 }, { code: 'M-0003', pieces: 12 }] });
        for (const odd of ['{{surtido: calcetines}}', '{{lista: zapatos, 3000}}', '{{cuenta: M-1}}', '{{otra: cosa}}', '{{busco: ¿qué?}}', 'mayoreo: x']) expect(readAsk(odd)).toBeNull();
        expect(readText('{{otra: cosa}}\n\nTexto')).toHaveLength(1);
        expect(slugOf('¿Qué vender el 14 de febrero?')).toBe('que-vender-el-14-de-febrero');
    });
});

describe('what somebody leaves to be told', () => {
    it('knows numbers of Mexico and e-mail addresses', () => {
        expect(contactOf('55 1234 5678')).toEqual({ contact: '525512345678', kind: 'whatsapp' });
        expect(contactOf('+52 1 55 1234 5678')).toEqual({ contact: '525512345678', kind: 'whatsapp' });
        expect(contactOf(' Ana@Correo.MX ')).toEqual({ contact: 'ana@correo.mx', kind: 'email' });
        for (const odd of ['', '1234', 'ana@', 'llámame', 'a b@c.mx']) expect(contactOf(odd)).toBeNull();
    });
    it('writes to them in their language', () => {
        const found = [{ id: 'x', title: 'iPhone 13 128 GB', price: 5800, currency: 'MXN' }];
        expect(tellMessage({ q: 'iPhone 13', max_price: 6000, lang: 'es' }, found)).toBe('Hola, somos DESCU. Buscabas iPhone 13 hasta $6,000. Acaban de publicar:\n• iPhone 13 128 GB, $5,800 MXN: https://descu.ai/product/x\nAbre el que te guste y escríbele al vendedor.');
        expect(tellMessage({ q: 'iPhone 13', max_price: null, lang: 'zh' }, found)).toContain('你在找iPhone 13，刚有人发布');
    });
});

test('hot words are read from the feed of Google Trends', () => {
    const xml = '<rss><channel><title>x</title><item><title>Día de Reyes</title><ht:approx_traffic>2000+</ht:approx_traffic><ht:news_item><ht:news_item_title>Qué regalar &amp; dónde</ht:news_item_title></ht:news_item></item><item><title><![CDATA[América vs Cruz Azul]]></title></item></channel></rss>';
    expect(readTrends(xml)).toEqual([{ word: 'día de reyes', traffic: 2000, news: 'Qué regalar & dónde' }, { word: 'américa vs cruz azul', traffic: null, news: null }]);
});
