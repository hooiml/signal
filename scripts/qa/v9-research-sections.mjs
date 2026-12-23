export async function chooseResearchSection(page, label) {
    const nav = page.getByRole('navigation', { name: /^(Company|Security) research$/ });
    await nav.waitFor();
    const trigger = nav.getByRole('button', { name: 'More research sections' });
    const compact = await trigger.isVisible();
    const name = compact && label === 'Financials & valuation' ? 'Financials' : label;
    const direct = nav.getByRole('link', { name, exact: true });
    if (!compact || await direct.isVisible()) return direct.click();
    await trigger.click();
    await nav.getByRole('dialog', { name: 'Research sections' }).getByRole('link', { name, exact: true }).click();
}
