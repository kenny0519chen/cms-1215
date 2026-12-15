using Microsoft.Data.SqlClient;

namespace CMS.API.Data;

public static class SqlErrors
{
    /// <summary>Primary key or unique index violation.</summary>
    public static bool IsDuplicateKey(this SqlException ex) => ex.Number is 2627 or 2601;

    /// <summary>Foreign key (or other constraint) violation.</summary>
    public static bool IsConstraintViolation(this SqlException ex) => ex.Number == 547;
}
