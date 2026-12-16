import asyncio
from playwright.async_api import async_playwright
URL = 'file:///home/claude/stunts-reborn/dist/index.html'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width':1280,'height':720})
        await pg.goto(URL); await pg.wait_for_timeout(4000)
        for tid in ['c2','c5','c12','c11']:
            await pg.evaluate(f"() => {{ const g = window.__game; g.startSession({{mode:'free', track: window.__career.find(t=>t.id==='{tid}')}}); g.debugAuto = true; }}")
            await pg.wait_for_timeout(5000)
            r = await pg.evaluate("""() => { const g = window.__game, i = g.renderer.info; 
              let meshes=0, tris=0; g.scene.traverse(o=>{ if(o.isMesh||o.isInstancedMesh){meshes++;} });
              const t0=performance.now(); for(let k=0;k<5;k++) g.renderer.render(g.scene, g.cam.camera); const rt=(performance.now()-t0)/5;
              const t1=performance.now(); for(let k=0;k<240;k++){ g.car.step(1/240);} const pt=(performance.now()-t1)/240;
              return {calls:i.render.calls, tris:i.render.triangles, meshes, geoms:i.memory.geometries, textures:i.memory.textures, renderMs:rt.toFixed(1), physStepMs:pt.toFixed(3), fps:g.fps} }""")
            print(tid, r)
            await pg.evaluate("() => window.__game.goMenu()"); await pg.wait_for_timeout(500)
        await b.close()
asyncio.run(main())
