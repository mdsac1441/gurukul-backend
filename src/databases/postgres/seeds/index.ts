
const main = async () => {
    console.log("Running all  asset seeders...");
    await import("./auth/index").then(async (module) => await module.super_admin());
    await import("./test").then(async (module) => await module.seedTests());
    console.log("All asset seeders completed.");

}

main().catch((err) => {
    console.error("Error seeding admin user:", err)
}).finally(() => {
    console.log("Asset seed file finished")
    process.exit(0)
})
