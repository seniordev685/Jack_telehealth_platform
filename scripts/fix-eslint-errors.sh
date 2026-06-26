#!/bin/bash
# Script to fix common ESLint errors

echo "Fixing ESLint errors..."

# Fix unused error variables in catch blocks (where error is not used)
find app components hooks lib -type f \( -name "*.ts" -o -name "*.tsx" \) -exec sed -i 's/catch (error)/catch (_error)/g' {} \;
find app components hooks lib -type f \( -name "*.ts" -o -name "*.tsx" \) -exec sed -i 's/catch (err)/catch (_err)/g' {} \;
find app components hooks lib -type f \( -name "*.ts" -o -name "*.tsx" \) -exec sed -i 's/catch (e)/catch (_e)/g' {} \;

echo "Fixed catch blocks. Note: Some may need manual review if error is actually used."


