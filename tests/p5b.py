import asyncio
from playwright.async_api import async_playwright
URL = 'file:///home/claude/stunts-reborn/dist/index.html'
OUT = '/home/claude/shots/p5b_'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width':1280,'height':720})
        logs = []
        pg.on('pageerror', lambda e: logs.append(f'PAGEERROR: {e}'))
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
        await pg.goto(URL); await pg.wait_for_timeout(1000)
        await pg.evaluate("() => { localStorage.clear(); localStorage.setItem('stuntsReborn.v1.profile', JSON.stringify({car:'vela',paints:{},wheels:{},medals:{c1:'gold'},finished:{}})); }")
        await pg.reload(); await pg.wait_for_timeout(4500)
        await pg.screenshot(path=OUT+'menu.png')
        # keyboard nav: arrow down then enter should start Quick Play (2nd item)
        await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('ArrowDown'); await pg.wait_for_timeout(200)
        print('focused:', await pg.evaluate("() => document.activeElement?.innerText"))
        await pg.keyboard.press('Enter'); await pg.wait_for_timeout(2500)
        await pg.screenshot(path=OUT+'help.png')
        print('state', await pg.evaluate("() => ({s: window.__game.state, t: window.__game.session?.track.name})"))
        await pg.evaluate("() => { window.__game.debugAuto = true; }")
        for i in range(60):
            await pg.wait_for_timeout(1000)
            if await pg.evaluate("() => !!document.querySelector('.results')"): break
        await pg.click('[data-a=replay]'); await pg.wait_for_timeout(1500)
        shots = []
        for k in range(6):
            await pg.wait_for_timeout(1500)
            shots.append(await pg.evaluate("() => window.__game.replay.shot"))
            if k == 3: await pg.screenshot(path=OUT+'director.png')
        print('director shots', shots)
        await pg.click('[data-a=style][data-s=free]'); await pg.wait_for_timeout(500)
        await pg.mouse.move(640, 300); await pg.mouse.down(); await pg.mouse.move(800, 260, steps=5); await pg.mouse.up()
        await pg.wait_for_timeout(800)
        await pg.screenshot(path=OUT+'free.png')
        print('free', await pg.evaluate("() => window.__game.replay.free"))
        print('\n'.join(logs[:10]))
        await b.close()
asyncio.run(main())
