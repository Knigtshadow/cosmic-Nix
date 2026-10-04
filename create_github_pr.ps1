# GitHub PR Creation Script
# Run this in PowerShell to create repo, push commits, and create PR

$REPO_NAME = "video-editor-ai"
$REPO_URL = "https://github.com/amr22/$REPO_NAME.git"
$BRANCH_NAME = "feat/system-4-node-compositor"

Write-Host "=== GitHub PR Creation Script ===" -ForegroundColor Green
Write-Host ""

# Step 1: Create repository on GitHub
Write-Host "Step 1: Creating GitHub repository..." -ForegroundColor Yellow
$browser = New-Object -ComObject InternetExplorer.Application
$browser.Navigate("https://github.com/new")
Write-Host "Please complete repository creation in browser: https://github.com/new"
Write-Host "Repository name: video-editor-ai"
Write-Host "Description: AI-powered video editing application with After Effects integration"
$browser.Visible = $true
Write-Host "After creating the repo, run Step 2 to push commits."
Write-Host ""

# Step 2: Configure git and push
Write-Host "=== Step 2: Pushing commits to GitHub ===" -ForegroundColor Green
Write-Host "Run this in Git Bash or PowerShell:"
Write-Host ""
Write-Host "cd 'D:/AI video audit'"
Write-Host "git remote add origin https://github.com/amr22/video-editor-ai.git"
Write-Host "git branch -M main"
Write-Host "git push -u origin main"
Write-Host ""

# Step 3: Create PR
Write-Host "=== Step 3: Creating PR on GitHub ===" -ForegroundColor Green
Write-Host "After pushing, go to: https://github.com/amr22/video-editor-ai/pulls/new"
Write-Host "Or click 'Compare & pull request' from the repository page"
Write-Host ""
Write-Host "PR Title: feat: fix ae_integration.py and add verify_integration.py"
Write-Host "PR Description: Fixed apply_effect import, added verification script for AE integration routes"
Write-Host ""
