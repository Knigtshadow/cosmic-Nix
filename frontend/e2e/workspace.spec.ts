import { test, expect } from '@playwright/test';

test.describe('Cosmic Nix Workspace', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForTimeout(1000);
  });

  test('should display header with workspace toggle', async ({ page }) => {
    const header = page.locator('header');
    await expect(header).toBeVisible();
    
    const cosmosBtn = page.locator('button:has-text("Cosmos")');
    const crimsonBtn = page.locator('button:has-text("Crimson")');
    await expect(cosmosBtn).toBeVisible();
    await expect(crimsonBtn).toBeVisible();
  });

  test('should show cosmic workspace by default', async ({ page }) => {
    const cosmosBtn = page.locator('button:has-text("Cosmos")');
    await expect(cosmosBtn).toHaveClass(/bg-\[\#6366f1\]/);
  });

  test('should switch to crimson workspace', async ({ page }) => {
    const crimsonBtn = page.locator('button:has-text("Crimson")');
    await crimsonBtn.click();
    await page.waitForTimeout(500);
    
    // Should show crimson workspace panels
    const projectsTab = page.locator('button:has-text("Projects")');
    await expect(projectsTab).toBeVisible();
  });

  test('should show 5 node types in cosmic workspace', async ({ page }) => {
    // Media node
    await expect(page.locator('text=Video Source')).toBeVisible();
    // Audio node
    await expect(page.locator('text=SFX Audio')).toBeVisible();
    // Text node
    await expect(page.locator('text=Typography Layer')).toBeVisible();
    // Shape node
    await expect(page.locator('text=Shape Generator')).toBeVisible();
    // Camera node
    await expect(page.locator('text=3D Camera')).toBeVisible();
  });

  test('should show Layers Hub bubble', async ({ page }) => {
    const layersHub = page.locator('text=Layers Hub');
    await expect(layersHub).toBeVisible();
  });

  test('should show Astral Inspector toggle', async ({ page }) => {
    const astralToggle = page.locator('text=Astral Inspector');
    await expect(astralToggle).toBeVisible();
  });

  test('should toggle Astral Inspector drawer', async ({ page }) => {
    const astralToggle = page.locator('text=Astral Inspector');
    await astralToggle.click();
    await page.waitForTimeout(500);
    
    // Should show Properties and Effects tabs
    await expect(page.locator('button:has-text("Properties")').last()).toBeVisible();
    await expect(page.locator('button:has-text("Effects")').last()).toBeVisible();
  });

  test('should show property ports on nodes', async ({ page }) => {
    const ports = page.locator('.property-port');
    const count = await ports.count();
    expect(count).toBeGreaterThan(0);
  });

  test('should show gradient wires', async ({ page }) => {
    const wires = page.locator('.wire-line');
    const count = await wires.count();
    expect(count).toBeGreaterThan(0);
  });

  test('should show audio mixer in crimson workspace', async ({ page }) => {
    const crimsonBtn = page.locator('button:has-text("Crimson")');
    await crimsonBtn.click();
    await page.waitForTimeout(500);
    
    // Audio mixer should be visible
    await expect(page.locator('text=A1-Score')).toBeVisible();
  });

  test('should show render queue in crimson workspace', async ({ page }) => {
    const crimsonBtn = page.locator('button:has-text("Crimson")');
    await crimsonBtn.click();
    await page.waitForTimeout(500);
    
    const renderTab = page.locator('button:has-text("Render")');
    await renderTab.click();
    await page.waitForTimeout(500);
    
    // Should show render queue content
    await expect(page.locator('text=Render Queue')).toBeVisible();
  });

  test('should show media library in crimson workspace', async ({ page }) => {
    const crimsonBtn = page.locator('button:has-text("Crimson")');
    await crimsonBtn.click();
    await page.waitForTimeout(500);
    
    const mediaTab = page.locator('button:has-text("Media")');
    await mediaTab.click();
    await page.waitForTimeout(500);
    
    // Should show media library content
    await expect(page.locator('text=Media Library')).toBeVisible();
  });
});
