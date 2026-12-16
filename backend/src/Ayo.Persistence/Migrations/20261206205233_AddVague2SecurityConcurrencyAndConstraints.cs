using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Ayo.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddVague2SecurityConcurrencyAndConstraints : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Persons_OrganizationId_PrimaryEmail",
                table: "Persons");

            migrationBuilder.AddColumn<string>(
                name: "SessionId",
                table: "RefreshTokens",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "RowVersion",
                table: "Persons",
                type: "bigint",
                nullable: false,
                defaultValue: 0L);

            migrationBuilder.AddColumn<uint>(
                name: "xmin",
                table: "Identities",
                type: "xid",
                rowVersion: true,
                nullable: false,
                defaultValue: 0u);

            migrationBuilder.AddColumn<uint>(
                name: "xmin",
                table: "Accounts",
                type: "xid",
                rowVersion: true,
                nullable: false,
                defaultValue: 0u);

            migrationBuilder.AddColumn<uint>(
                name: "xmin",
                table: "AccessRequests",
                type: "xid",
                rowVersion: true,
                nullable: false,
                defaultValue: 0u);

            migrationBuilder.CreateIndex(
                name: "IX_Persons_OrganizationId_PrimaryEmail",
                table: "Persons",
                columns: new[] { "OrganizationId", "PrimaryEmail" },
                unique: true,
                filter: "\"PrimaryEmail\" <> ''");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Persons_OrganizationId_PrimaryEmail",
                table: "Persons");

            migrationBuilder.DropColumn(
                name: "SessionId",
                table: "RefreshTokens");

            migrationBuilder.DropColumn(
                name: "RowVersion",
                table: "Persons");

            migrationBuilder.DropColumn(
                name: "xmin",
                table: "Identities");

            migrationBuilder.DropColumn(
                name: "xmin",
                table: "Accounts");

            migrationBuilder.DropColumn(
                name: "xmin",
                table: "AccessRequests");

            migrationBuilder.CreateIndex(
                name: "IX_Persons_OrganizationId_PrimaryEmail",
                table: "Persons",
                columns: new[] { "OrganizationId", "PrimaryEmail" });
        }
    }
}
