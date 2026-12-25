
const main = async () => {
    console.log("Running all  asset seeders...");
//     await import("./asset/chain").then(async (module) => await module.chain());
//     await import("./asset/asset").then(async (module) => await module.asset());
    await import("./test").then(async (module) => await module.seedTests());
//     console.log("All asset seeders completed.");

}

main().catch((err) => {
    console.error("Error seeding admin user:", err)
}).finally(() => {
    console.log("Asset seed file finished")
    process.exit(0)
})
